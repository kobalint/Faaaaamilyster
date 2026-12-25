package hu.family.faaaaamilyster;

import android.content.Context;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "SonosLocal")
public class SonosLocalPlugin extends Plugin {

    private static final int SONOS_PORT = 1400;
    private static final String SSDP_ADDRESS = "239.255.255.250";
    private static final int SSDP_PORT = 1900;
    private static final String AV_TRANSPORT_SERVICE = "urn:schemas-upnp-org:service:AVTransport:1";
    private static final String AV_TRANSPORT_PATH = "/MediaRenderer/AVTransport/Control";
    private static final String ZGT_SERVICE = "urn:schemas-upnp-org:service:ZoneGroupTopology:1";
    private static final String ZGT_PATH = "/ZoneGroupTopology/Control";
    private static final String CONTENT_DIR_SERVICE = "urn:schemas-upnp-org:service:ContentDirectory:1";
    private static final String CONTENT_DIR_PATH = "/MediaServer/ContentDirectory/Control";

    private static final Pattern LOCATION_IP_PATTERN = Pattern.compile(
        "LOCATION:\\s*https?://([0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+):1400",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern URL_IP_PATTERN = Pattern.compile(
        "https?://([0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+)(?::\\d+)?",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ATTR_PATTERN = Pattern.compile("([A-Za-z0-9_:-]+)=\"([^\"]*)\"");
    private static final Pattern TRACK_URI_PATTERN = Pattern.compile("spotify:track:([A-Za-z0-9]+)");
    private static final Pattern TRACK_URL_PATTERN = Pattern.compile("open\\.spotify\\.com/track/([A-Za-z0-9]+)");
    private static final Pattern UPNP_ERROR_PATTERN = Pattern.compile("<errorCode>(\\d+)</errorCode>");
    private static final Pattern SPOTIFY_SID_PATTERN = Pattern.compile("sid=(\\d+)");
    private static final Pattern SPOTIFY_SN_PATTERN = Pattern.compile("sn=(\\d+)");
    private static final Pattern CDUDN_PATTERN = Pattern.compile(
        "(SA_RINCON\\d+_X_#Svc\\d+-0-Token|SA_RINCON\\d+_[A-Za-z0-9_-]+)"
    );
    private static final Pattern ACCOUNT_PATTERN = Pattern.compile(
        "<Account[^>]*Type=\"(2311|3079)\"[^>]*SerialNum=\"(\\d+)\""
    );
    private static final Pattern ACCOUNT_ALT_PATTERN = Pattern.compile(
        "<Account[^>]*SerialNum=\"(\\d+)\"[^>]*Type=\"(2311|3079)\""
    );
    private static final Pattern REL_TIME_PATTERN = Pattern.compile("<RelTime>([^<]+)</RelTime>");
    private static final Pattern FIRST_TRACK_PATTERN = Pattern.compile(
        "<FirstTrackNumberEnqueued>(\\d+)</FirstTrackNumberEnqueued>"
    );
    private static final Pattern ROOM_NAME_PATTERN = Pattern.compile("<roomName>([^<]+)</roomName>");
    private static final Pattern UDN_PATTERN = Pattern.compile("<UDN>(?:uuid:)?([^<]+)</UDN>");

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, SpotifyCred> cachedCreds = new ConcurrentHashMap<>();

    private static class SpotifyCred {
        final int sid;
        final String sn;
        final String cdudn;

        SpotifyCred(int sid, String sn, String cdudn) {
            this.sid = sid;
            this.sn = sn == null ? "" : sn;
            this.cdudn = cdudn;
        }

        String key() {
            return sid + "|" + sn + "|" + cdudn;
        }
    }

    private static class SpeakerInfo {
        String ip;
        String uuid;
        String name;
        String coordinatorIp;
        String coordinatorUuid;
        List<String> memberNames = new ArrayList<>();

        JSObject toJSObject() {
            JSObject obj = new JSObject();
            obj.put("ip", ip);
            obj.put("uuid", uuid);
            obj.put("name", name);
            obj.put("coordinatorIp", coordinatorIp);
            obj.put("coordinatorUuid", coordinatorUuid);
            JSArray names = new JSArray();
            for (String m : memberNames) {
                names.put(m);
            }
            obj.put("memberNames", names);
            return obj;
        }
    }

    private static class SonosSoapException extends IOException {
        final String upnpCode;

        SonosSoapException(String message, String upnpCode) {
            super(message);
            this.upnpCode = upnpCode;
        }
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void discoverSpeakers(PluginCall call) {
        String manualIp = call.getString("manualIp", "").trim();
        executor.execute(() -> {
            try {
                List<String> seedIps = new ArrayList<>();
                if (!manualIp.isEmpty()) {
                    if (!manualIp.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) {
                        call.reject("Érvénytelen IP-cím formátum (pl. 192.168.1.50).");
                        return;
                    }
                    seedIps.add(manualIp);
                } else {
                    seedIps.addAll(discoverViaSsdp());
                }

                List<SpeakerInfo> speakers = new ArrayList<>();
                String lastError = null;
                for (String seedIp : seedIps) {
                    try {
                        speakers = fetchZoneGroupTopology(seedIp);
                        if (!speakers.isEmpty()) {
                            break;
                        }
                    } catch (Exception e) {
                        lastError = e.getMessage();
                    }
                }

                if (speakers.isEmpty() && !seedIps.isEmpty()) {
                    for (String ip : seedIps) {
                        try {
                            SpeakerInfo single = fetchSingleSpeakerDescription(ip);
                            if (single != null) {
                                speakers.add(single);
                            }
                        } catch (Exception e) {
                            lastError = e.getMessage();
                        }
                    }
                }

                if (!manualIp.isEmpty() && speakers.isEmpty()) {
                    call.reject(
                        "Nem érhető el Sonos hangszóró ezen az IP-n (" + manualIp + ":1400)" +
                        (lastError != null ? ": " + lastError : ".")
                    );
                    return;
                }

                JSArray list = new JSArray();
                for (SpeakerInfo s : speakers) {
                    list.put(s.toJSObject());
                }
                JSObject result = new JSObject();
                result.put("speakers", list);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Sonos keresési hiba: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void playSpotifyTrack(PluginCall call) {
        String ipParam = call.getString("ip", "").trim();
        String coordUuidParam = call.getString("coordinatorUuid", "").trim();
        String trackUri = call.getString("trackUri", "").trim();
        int positionMs = Math.max(0, call.getInt("positionMs", 0));

        if (ipParam.isEmpty()) {
            call.reject("Hiányzik a Sonos hangszóró IP-címe.");
            return;
        }
        String trackId = extractTrackId(trackUri);
        if (trackId == null) {
            call.reject("Érvénytelen Spotify dal URI: " + trackUri);
            return;
        }

        executor.execute(() -> {
            try {
                String coordIp = ipParam;
                String coordUuid = coordUuidParam;

                // Ensure we have coordinator UUID & fresh coordinator IP if speaker was regrouped
                if (coordUuid.isEmpty()) {
                    SpeakerInfo info = tryFetchSingleDescription(coordIp);
                    if (info != null && info.uuid != null) {
                        coordUuid = info.uuid;
                    }
                }

                List<SpotifyCred> candidates = detectSpotifyCredentials(coordIp);
                Exception lastErr = null;
                String lastCode = null;
                boolean refreshedTopology = false;

                for (int attempt = 0; attempt < candidates.size(); attempt++) {
                    SpotifyCred cred = candidates.get(attempt);
                    try {
                        playWithCredential(coordIp, coordUuid, trackId, cred);
                        cachedCreds.put(coordIp, cred);

                        if (positionMs > 0) {
                            seekWithRetry(coordIp, positionMs);
                        }

                        JSObject res = new JSObject();
                        res.put("ok", true);
                        res.put("usedCoordinatorIp", coordIp);
                        call.resolve(res);
                        return;
                    } catch (SonosSoapException soapErr) {
                        lastErr = soapErr;
                        lastCode = soapErr.upnpCode;
                        // If speaker became a slave in a group, refresh coordinator once
                        if (!refreshedTopology && ("701".equals(soapErr.upnpCode) || "800".equals(soapErr.upnpCode))) {
                            refreshedTopology = true;
                            SpeakerInfo refreshed = tryResolveCoordinator(coordIp, coordUuid);
                            if (refreshed != null && !refreshed.coordinatorIp.isEmpty()) {
                                coordIp = refreshed.coordinatorIp;
                                coordUuid = refreshed.coordinatorUuid;
                                try {
                                    playWithCredential(coordIp, coordUuid, trackId, cred);
                                    cachedCreds.put(coordIp, cred);
                                    if (positionMs > 0) {
                                        seekWithRetry(coordIp, positionMs);
                                    }
                                    JSObject res = new JSObject();
                                    res.put("ok", true);
                                    res.put("usedCoordinatorIp", coordIp);
                                    call.resolve(res);
                                    return;
                                } catch (Exception retryErr) {
                                    lastErr = retryErr;
                                    if (retryErr instanceof SonosSoapException) {
                                        lastCode = ((SonosSoapException) retryErr).upnpCode;
                                    }
                                }
                            }
                        }
                    } catch (Exception err) {
                        lastErr = err;
                    }
                }

                String codeInfo = lastCode != null ? " (UPnP " + lastCode + ")" : "";
                String details = lastErr != null && lastErr.getMessage() != null ? " " + lastErr.getMessage() : "";
                call.reject(
                    "Sonos lejátszási hiba" + codeInfo +
                    " — ellenőrizd, hogy a Sonos appban hozzá van-e kapcsolva a Spotify fiókod!" +
                    details
                );
            } catch (Exception e) {
                call.reject("Sonos lejátszási hiba: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        String ip = call.getString("ip", "").trim();
        if (ip.isEmpty()) {
            call.reject("Hiányzik a Sonos IP-címe.");
            return;
        }
        executor.execute(() -> {
            try {
                sendSoap(
                    ip,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "Pause",
                    "<InstanceID>0</InstanceID>"
                );
                call.resolve();
            } catch (Exception e) {
                call.reject("Sonos szüneteltetési hiba: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void resume(PluginCall call) {
        String ip = call.getString("ip", "").trim();
        if (ip.isEmpty()) {
            call.reject("Hiányzik a Sonos IP-címe.");
            return;
        }
        executor.execute(() -> {
            try {
                sendSoap(
                    ip,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "Play",
                    "<InstanceID>0</InstanceID><Speed>1</Speed>"
                );
                call.resolve();
            } catch (Exception e) {
                call.reject("Sonos folytatási hiba: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void seek(PluginCall call) {
        String ip = call.getString("ip", "").trim();
        int positionMs = Math.max(0, call.getInt("positionMs", 0));
        if (ip.isEmpty()) {
            call.reject("Hiányzik a Sonos IP-címe.");
            return;
        }
        executor.execute(() -> {
            try {
                sendSeekRelTime(ip, positionMs);
                call.resolve();
            } catch (Exception e) {
                call.reject("Sonos tekerési hiba: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void getPositionMs(PluginCall call) {
        String ip = call.getString("ip", "").trim();
        if (ip.isEmpty()) {
            JSObject out = new JSObject();
            out.put("positionMs", -1);
            call.resolve(out);
            return;
        }
        executor.execute(() -> {
            try {
                String xml = sendSoap(
                    ip,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "GetPositionInfo",
                    "<InstanceID>0</InstanceID>"
                );
                Matcher m = REL_TIME_PATTERN.matcher(xml);
                int pos = m.find() ? parseRelTimeMs(m.group(1)) : -1;
                JSObject out = new JSObject();
                out.put("positionMs", pos);
                call.resolve(out);
            } catch (Exception e) {
                JSObject out = new JSObject();
                out.put("positionMs", -1);
                call.resolve(out);
            }
        });
    }

    private List<String> discoverViaSsdp() {
        Set<String> ips = new LinkedHashSet<>();
        WifiManager.MulticastLock lock = null;
        DatagramSocket socket = null;
        try {
            WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                lock = wifi.createMulticastLock("faaaaamilyster-sonos-ssdp");
                lock.setReferenceCounted(false);
                lock.acquire();
            }

            socket = new DatagramSocket();
            socket.setSoTimeout(600);
            InetAddress group = InetAddress.getByName(SSDP_ADDRESS);
            String query =
                "M-SEARCH * HTTP/1.1\r\n" +
                "HOST: 239.255.255.250:1900\r\n" +
                "MAN: \"ssdp:discover\"\r\n" +
                "MX: 2\r\n" +
                "ST: urn:schemas-upnp-org:device:ZonePlayer:1\r\n\r\n";
            byte[] payload = query.getBytes(StandardCharsets.UTF_8);

            // Send twice spaced 250ms apart for better UDP reliability
            socket.send(new DatagramPacket(payload, payload.length, group, SSDP_PORT));
            try {
                Thread.sleep(250);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            socket.send(new DatagramPacket(payload, payload.length, group, SSDP_PORT));

            byte[] buffer = new byte[4096];
            long deadline = System.currentTimeMillis() + 2200;
            while (System.currentTimeMillis() < deadline) {
                try {
                    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                    socket.receive(packet);
                    String response = new String(
                        packet.getData(),
                        0,
                        packet.getLength(),
                        StandardCharsets.UTF_8
                    );
                    Matcher matcher = LOCATION_IP_PATTERN.matcher(response);
                    if (matcher.find()) {
                        ips.add(matcher.group(1));
                    } else if (response.toLowerCase(Locale.US).contains("sonos")) {
                        ips.add(packet.getAddress().getHostAddress());
                    }
                } catch (SocketTimeoutException ignored) {
                    // Continue waiting until deadline
                }
            }
        } catch (Exception ignored) {
            // Best-effort discovery; manual IP fallback always available
        } finally {
            if (socket != null) {
                socket.close();
            }
            if (lock != null && lock.isHeld()) {
                try {
                    lock.release();
                } catch (Exception ignored) {
                    // Ignore release error
                }
            }
        }
        return new ArrayList<>(ips);
    }

    private List<SpeakerInfo> fetchZoneGroupTopology(String seedIp) throws IOException {
        String response = sendSoap(
            seedIp,
            ZGT_PATH,
            ZGT_SERVICE,
            "GetZoneGroupState",
            ""
        );
        int start = response.indexOf("<ZoneGroupState>");
        int end = response.indexOf("</ZoneGroupState>");
        if (start < 0 || end <= start) {
            return new ArrayList<>();
        }
        String rawInner = response.substring(start + "<ZoneGroupState>".length(), end);
        String xml = unescapeXml(rawInner);

        List<SpeakerInfo> groups = new ArrayList<>();
        Pattern groupPattern = Pattern.compile(
            "<ZoneGroup\\s+([^>]*)>(.*?)</ZoneGroup>",
            Pattern.DOTALL
        );
        Pattern memberPattern = Pattern.compile("<ZoneGroupMember\\s+([^>]*)/>");

        Matcher gm = groupPattern.matcher(xml);
        while (gm.find()) {
            Map<String, String> groupAttrs = parseAttrs(gm.group(1));
            String coordinatorUuid = groupAttrs.getOrDefault("Coordinator", "");
            String body = gm.group(2);

            List<Map<String, String>> visibleMembers = new ArrayList<>();
            Map<String, String> coordinatorMember = null;

            Matcher mm = memberPattern.matcher(body);
            while (mm.find()) {
                Map<String, String> attrs = parseAttrs(mm.group(1));
                String uuid = attrs.getOrDefault("UUID", "");
                if (uuid.equals(coordinatorUuid)) {
                    coordinatorMember = attrs;
                }
                if ("1".equals(attrs.getOrDefault("Invisible", "0"))) {
                    continue;
                }
                visibleMembers.add(attrs);
            }

            if (visibleMembers.isEmpty()) continue;

            Map<String, String> lead = coordinatorMember != null ? coordinatorMember : visibleMembers.get(0);
            String coordIp = extractIpFromUrl(lead.getOrDefault("Location", ""));
            if (coordIp.isEmpty()) continue;

            SpeakerInfo info = new SpeakerInfo();
            info.ip = coordIp;
            info.uuid = lead.getOrDefault("UUID", coordinatorUuid);
            info.coordinatorIp = coordIp;
            info.coordinatorUuid = coordinatorUuid.isEmpty() ? info.uuid : coordinatorUuid;

            String leadName = lead.getOrDefault("ZoneName", "Sonos");
            List<String> extraNames = new ArrayList<>();
            for (Map<String, String> vm : visibleMembers) {
                String zName = vm.getOrDefault("ZoneName", "");
                if (!zName.isEmpty()) {
                    info.memberNames.add(zName);
                    if (!zName.equals(leadName)) {
                        extraNames.add(zName);
                    }
                }
            }
            if (extraNames.isEmpty()) {
                info.name = leadName;
            } else {
                info.name = leadName + " (+ " + String.join(", ", extraNames) + ")";
            }
            groups.add(info);
        }

        return groups;
    }

    private SpeakerInfo tryResolveCoordinator(String currentIp, String currentUuid) {
        try {
            List<SpeakerInfo> groups = fetchZoneGroupTopology(currentIp);
            for (SpeakerInfo g : groups) {
                if (!currentUuid.isEmpty() && currentUuid.equals(g.coordinatorUuid)) {
                    return g;
                }
                if (currentIp.equals(g.ip) || currentIp.equals(g.coordinatorIp)) {
                    return g;
                }
            }
            return groups.isEmpty() ? null : groups.get(0);
        } catch (Exception e) {
            return null;
        }
    }

    private SpeakerInfo tryFetchSingleDescription(String ip) {
        try {
            return fetchSingleSpeakerDescription(ip);
        } catch (Exception e) {
            return null;
        }
    }

    private SpeakerInfo fetchSingleSpeakerDescription(String ip) throws IOException {
        String xml = httpGet("http://" + ip + ":" + SONOS_PORT + "/xml/device_description.xml", 2000);
        if (xml == null || !xml.contains("RINCON_")) {
            return null;
        }
        SpeakerInfo info = new SpeakerInfo();
        info.ip = ip;
        info.coordinatorIp = ip;
        Matcher roomMatcher = ROOM_NAME_PATTERN.matcher(xml);
        info.name = roomMatcher.find() ? unescapeXml(roomMatcher.group(1)).trim() : "Sonos (" + ip + ")";
        Matcher udnMatcher = UDN_PATTERN.matcher(xml);
        info.uuid = udnMatcher.find() ? udnMatcher.group(1).trim() : "";
        info.coordinatorUuid = info.uuid;
        info.memberNames.add(info.name);
        return info;
    }

    private List<SpotifyCred> detectSpotifyCredentials(String coordinatorIp) {
        Map<String, SpotifyCred> ordered = new LinkedHashMap<>();

        SpotifyCred cached = cachedCreds.get(coordinatorIp);
        if (cached != null) {
            ordered.put(cached.key(), cached);
        }

        // Inspect live player state & queue for an authentic Spotify credential
        try {
            String posInfo = sendSoap(
                coordinatorIp,
                AV_TRANSPORT_PATH,
                AV_TRANSPORT_SERVICE,
                "GetPositionInfo",
                "<InstanceID>0</InstanceID>"
            );
            addCredFromXml(ordered, posInfo);
        } catch (Exception ignored) {
            // Continue
        }

        try {
            String mediaInfo = sendSoap(
                coordinatorIp,
                AV_TRANSPORT_PATH,
                AV_TRANSPORT_SERVICE,
                "GetMediaInfo",
                "<InstanceID>0</InstanceID>"
            );
            addCredFromXml(ordered, mediaInfo);
        } catch (Exception ignored) {
            // Continue
        }

        try {
            String browseXml = sendSoap(
                coordinatorIp,
                CONTENT_DIR_PATH,
                CONTENT_DIR_SERVICE,
                "Browse",
                "<ObjectID>Q:0</ObjectID>" +
                "<BrowseFlag>BrowseDirectChildren</BrowseFlag>" +
                "<Filter>*</Filter>" +
                "<StartingIndex>0</StartingIndex>" +
                "<RequestedCount>15</RequestedCount>" +
                "<SortCriteria></SortCriteria>"
            );
            addCredFromXml(ordered, unescapeXml(browseXml));
        } catch (Exception ignored) {
            // Continue
        }

        // Legacy /status/accounts check (still works on some firmware versions)
        try {
            String accountsXml = httpGet(
                "http://" + coordinatorIp + ":" + SONOS_PORT + "/status/accounts",
                1000
            );
            if (accountsXml != null) {
                Matcher am = ACCOUNT_PATTERN.matcher(accountsXml);
                while (am.find()) {
                    addAccountCred(ordered, am.group(1), am.group(2));
                }
                Matcher amAlt = ACCOUNT_ALT_PATTERN.matcher(accountsXml);
                while (amAlt.find()) {
                    addAccountCred(ordered, amAlt.group(2), amAlt.group(1));
                }
            }
        } catch (Exception ignored) {
            // Continue
        }

        // Ordered defaults: EU (2311, sid=9) first, then US (3079, sid=12)
        SpotifyCred[] defaults = new SpotifyCred[] {
            new SpotifyCred(9, "1", "SA_RINCON2311_X_#Svc2311-0-Token"),
            new SpotifyCred(9, "0", "SA_RINCON2311_X_#Svc2311-0-Token"),
            new SpotifyCred(9, "", "SA_RINCON2311_X_#Svc2311-0-Token"),
            new SpotifyCred(12, "1", "SA_RINCON3079_X_#Svc3079-0-Token"),
            new SpotifyCred(12, "0", "SA_RINCON3079_X_#Svc3079-0-Token"),
            new SpotifyCred(12, "", "SA_RINCON3079_X_#Svc3079-0-Token"),
        };
        for (SpotifyCred d : defaults) {
            ordered.putIfAbsent(d.key(), d);
        }

        return new ArrayList<>(ordered.values());
    }

    private void addAccountCred(Map<String, SpotifyCred> ordered, String type, String sn) {
        if ("2311".equals(type)) {
            SpotifyCred c = new SpotifyCred(9, sn, "SA_RINCON2311_X_#Svc2311-0-Token");
            ordered.putIfAbsent(c.key(), c);
        } else if ("3079".equals(type)) {
            SpotifyCred c = new SpotifyCred(12, sn, "SA_RINCON3079_X_#Svc3079-0-Token");
            ordered.putIfAbsent(c.key(), c);
        }
    }

    private void addCredFromXml(Map<String, SpotifyCred> ordered, String xml) {
        if (xml == null || !xml.contains("x-sonos-spotify")) return;
        String unescaped = unescapeXml(xml);
        Matcher sidMatcher = SPOTIFY_SID_PATTERN.matcher(unescaped);
        Matcher snMatcher = SPOTIFY_SN_PATTERN.matcher(unescaped);
        Matcher cdMatcher = CDUDN_PATTERN.matcher(unescaped);

        if (sidMatcher.find()) {
            int sid = Integer.parseInt(sidMatcher.group(1));
            String sn = snMatcher.find() ? snMatcher.group(1) : "";
            String cdudn = cdMatcher.find()
                ? cdMatcher.group(1)
                : (sid == 12 ? "SA_RINCON3079_X_#Svc3079-0-Token" : "SA_RINCON2311_X_#Svc2311-0-Token");
            SpotifyCred cred = new SpotifyCred(sid, sn, cdudn);
            ordered.putIfAbsent(cred.key(), cred);
        }
    }

    private void playWithCredential(
        String coordIp,
        String coordUuid,
        String trackId,
        SpotifyCred cred
    ) throws IOException {
        String rawSonosUri =
            "x-sonos-spotify:spotify%3atrack%3a" + trackId +
            "?sid=" + cred.sid +
            "&flags=8224" +
            (cred.sn.isEmpty() ? "" : "&sn=" + cred.sn);

        // Neutral spoiler-free DIDL-Lite metadata
        String didl =
            "<DIDL-Lite xmlns:dc=\"http://purl.org/dc/elements/1.1/\" " +
            "xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\" " +
            "xmlns:r=\"urn:schemas-rinconnetworks-com:metadata-1-0/\" " +
            "xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\">" +
            "<item id=\"00032020spotify%3atrack%3a" + trackId + "\" parentID=\"-1\" restricted=\"true\">" +
            "<dc:title>Faaaaamilyster</dc:title>" +
            "<upnp:class>object.item.audioItem.musicTrack</upnp:class>" +
            "<desc id=\"cdudn\" nameSpace=\"urn:schemas-rinconnetworks-com:metadata-1-0/\">" +
            escapeXml(cred.cdudn) +
            "</desc>" +
            "</item></DIDL-Lite>";

        String escapedUri = escapeXml(rawSonosUri);
        String escapedDidl = escapeXml(didl);

        // Prefer Queue path (most reliable on modern Sonos S2 firmware)
        if (coordUuid != null && !coordUuid.isEmpty()) {
            try {
                // Clear previous queue first so Sonos never replays a stale track #1
                try {
                    sendSoap(
                        coordIp,
                        AV_TRANSPORT_PATH,
                        AV_TRANSPORT_SERVICE,
                        "RemoveAllTracksFromQueue",
                        "<InstanceID>0</InstanceID>"
                    );
                } catch (Exception ignored) {
                    // Proceed even if queue was already empty or restricted
                }

                String queueResp = sendSoap(
                    coordIp,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "AddURIToQueue",
                    "<InstanceID>0</InstanceID>" +
                    "<EnqueuedURI>" + escapedUri + "</EnqueuedURI>" +
                    "<EnqueuedURIMetaData>" + escapedDidl + "</EnqueuedURIMetaData>" +
                    "<DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued>" +
                    "<EnqueueAsNext>1</EnqueueAsNext>"
                );
                Matcher tm = FIRST_TRACK_PATTERN.matcher(queueResp);
                String trackNum = tm.find() ? tm.group(1) : "1";

                String queueUri = escapeXml("x-rincon-queue:" + coordUuid + "#0");
                sendSoap(
                    coordIp,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "SetAVTransportURI",
                    "<InstanceID>0</InstanceID>" +
                    "<CurrentURI>" + queueUri + "</CurrentURI>" +
                    "<CurrentURIMetaData></CurrentURIMetaData>"
                );
                sendSoap(
                    coordIp,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "Seek",
                    "<InstanceID>0</InstanceID><Unit>TRACK_NR</Unit><Target>" + trackNum + "</Target>"
                );
                sendSoap(
                    coordIp,
                    AV_TRANSPORT_PATH,
                    AV_TRANSPORT_SERVICE,
                    "Play",
                    "<InstanceID>0</InstanceID><Speed>1</Speed>"
                );
                return;
            } catch (Exception ignored) {
                // Fall back to direct SetAVTransportURI below
            }
        }

        // Direct SetAVTransportURI fallback
        sendSoap(
            coordIp,
            AV_TRANSPORT_PATH,
            AV_TRANSPORT_SERVICE,
            "SetAVTransportURI",
            "<InstanceID>0</InstanceID>" +
            "<CurrentURI>" + escapedUri + "</CurrentURI>" +
            "<CurrentURIMetaData>" + escapedDidl + "</CurrentURIMetaData>"
        );
        sendSoap(
            coordIp,
            AV_TRANSPORT_PATH,
            AV_TRANSPORT_SERVICE,
            "Play",
            "<InstanceID>0</InstanceID><Speed>1</Speed>"
        );
    }

    private void seekWithRetry(String ip, int positionMs) {
        try {
            Thread.sleep(450);
            sendSeekRelTime(ip, positionMs);
        } catch (Exception first) {
            try {
                Thread.sleep(500);
                sendSeekRelTime(ip, positionMs);
            } catch (Exception ignored) {
                // Keep track playing even if Sonos ignores the seek offset
            }
        }
    }

    private void sendSeekRelTime(String ip, int positionMs) throws IOException {
        sendSoap(
            ip,
            AV_TRANSPORT_PATH,
            AV_TRANSPORT_SERVICE,
            "Seek",
            "<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>" +
            formatRelTime(positionMs) +
            "</Target>"
        );
    }

    private String sendSoap(
        String ip,
        String path,
        String serviceType,
        String action,
        String innerXml
    ) throws IOException {
        String envelope =
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
            "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" " +
            "s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\">" +
            "<s:Body>" +
            "<u:" + action + " xmlns:u=\"" + serviceType + "\">" +
            innerXml +
            "</u:" + action + ">" +
            "</s:Body></s:Envelope>";

        HttpURLConnection conn = null;
        try {
            URL url = new URL("http://" + ip + ":" + SONOS_PORT + path);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(4500);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\"");
            conn.setRequestProperty("SOAPACTION", "\"" + serviceType + "#" + action + "\"");

            byte[] bytes = envelope.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }

            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String body = readStream(stream);
            if (status >= 400) {
                Matcher em = UPNP_ERROR_PATTERN.matcher(body);
                String code = em.find() ? em.group(1) : String.valueOf(status);
                throw new SonosSoapException("HTTP " + status, code);
            }
            return body;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private String httpGet(String urlStr, int timeoutMs) throws IOException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) return null;
            return readStream(conn.getInputStream());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String readStream(InputStream is) throws IOException {
        if (is == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
            }
        }
        return sb.toString();
    }

    private static String extractTrackId(String input) {
        if (input == null) return null;
        Matcher uri = TRACK_URI_PATTERN.matcher(input);
        if (uri.find()) return uri.group(1);
        Matcher url = TRACK_URL_PATTERN.matcher(input);
        if (url.find()) return url.group(1);
        return null;
    }

    private static String extractIpFromUrl(String url) {
        Matcher m = URL_IP_PATTERN.matcher(url);
        return m.find() ? m.group(1) : "";
    }

    private static Map<String, String> parseAttrs(String attrText) {
        Map<String, String> map = new LinkedHashMap<>();
        Matcher m = ATTR_PATTERN.matcher(attrText);
        while (m.find()) {
            map.put(m.group(1), unescapeXml(m.group(2)));
        }
        return map;
    }

    private static String formatRelTime(int positionMs) {
        int totalSeconds = Math.max(0, positionMs / 1000);
        int hours = totalSeconds / 3600;
        int minutes = (totalSeconds % 3600) / 60;
        int seconds = totalSeconds % 60;
        return String.format(Locale.US, "%02d:%02d:%02d", hours, minutes, seconds);
    }

    private static int parseRelTimeMs(String relTime) {
        if (relTime == null) return -1;
        String[] parts = relTime.trim().split(":");
        if (parts.length != 3) return -1;
        try {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            int s = Integer.parseInt(parts[2]);
            return ((h * 3600) + (m * 60) + s) * 1000;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static String escapeXml(String s) {
        if (s == null) return "";
        return s
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;");
    }

    private static String unescapeXml(String s) {
        if (s == null) return "";
        return s
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&amp;", "&");
    }
}
