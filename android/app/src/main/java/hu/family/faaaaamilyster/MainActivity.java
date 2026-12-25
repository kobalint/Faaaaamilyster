package hu.family.faaaaamilyster;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SonosLocalPlugin.class);
        registerPlugin(PhoneSpotifyPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
