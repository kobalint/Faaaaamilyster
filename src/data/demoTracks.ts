import type { Track } from '../types/game';

function makeArtDataUri(c1: string, c2: string, emoji: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="240" height="240" rx="28" fill="url(#g)"/>
    <circle cx="120" cy="120" r="76" fill="#0E0A1A" fill-opacity="0.35"/>
    <text x="120" y="138" font-size="68" text-anchor="middle">${emoji}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface RawDemoTrack {
  id: string;
  title: string;
  artists: string;
  albumName: string;
  year: number;
  c1: string;
  c2: string;
  emoji: string;
}

const RAW_DEMO: RawDemoTrack[] = [
  { id: 'demo-1', title: 'Gyöngyhajú lány', artists: 'Omega', albumName: '10000 lépés', year: 1969, c1: '#FF2E93', c2: '#4A154B', emoji: '🎸' },
  { id: 'demo-2', title: 'Bohemian Rhapsody', artists: 'Queen', albumName: 'A Night at the Opera', year: 1975, c1: '#FFB800', c2: '#7A2048', emoji: '👑' },
  { id: 'demo-3', title: 'Dancing Queen', artists: 'ABBA', albumName: 'Arrival', year: 1976, c1: '#00E5FF', c2: '#3B28CC', emoji: '🪩' },
  { id: 'demo-4', title: 'Hotel California', artists: 'Eagles', albumName: 'Hotel California', year: 1976, c1: '#FF7A00', c2: '#2C1654', emoji: '🌴' },
  { id: 'demo-5', title: 'Csavard fel a szőnyeget', artists: 'Hungária', albumName: 'Rock and Roll Party', year: 1980, c1: '#FF2E93', c2: '#FF7A00', emoji: '🕺' },
  { id: 'demo-6', title: 'Billie Jean', artists: 'Michael Jackson', albumName: 'Thriller', year: 1982, c1: '#1F1C2C', c2: '#FF2E93', emoji: '🧤' },
  { id: 'demo-7', title: 'Santa Maria', artists: 'Neoton Família', albumName: 'Napraforgó', year: 1979, c1: '#00E5FF', c2: '#FF2E93', emoji: '⛵' },
  { id: 'demo-8', title: 'Take On Me', artists: 'a-ha', albumName: 'Hunting High and Low', year: 1985, c1: '#00E5FF', c2: '#1B1464', emoji: '✏️' },
  { id: 'demo-9', title: 'Like a Prayer', artists: 'Madonna', albumName: 'Like a Prayer', year: 1989, c1: '#8E2DE2', c2: '#FF2E93', emoji: '✨' },
  { id: 'demo-10', title: 'Szállj el kismadár', artists: 'Republic', albumName: 'Indul a mandula!!!', year: 1990, c1: '#FFB800', c2: '#0072FF', emoji: '🕊️' },
  { id: 'demo-11', title: 'Smells Like Teen Spirit', artists: 'Nirvana', albumName: 'Nevermind', year: 1991, c1: '#00B4DB', c2: '#004E92', emoji: '⚡' },
  { id: 'demo-12', title: 'A zene az kell', artists: 'LGT', albumName: 'Búcsúkoncert', year: 1992, c1: '#FF7A00', c2: '#4B134F', emoji: '🎹' },
  { id: 'demo-13', title: 'Wonderwall', artists: 'Oasis', albumName: '(What’s the Story) Morning Glory?', year: 1995, c1: '#3A7BD5', c2: '#3A6073', emoji: '🎤' },
  { id: 'demo-14', title: 'Wannabe', artists: 'Spice Girls', albumName: 'Spice', year: 1996, c1: '#FF2E93', c2: '#FFB800', emoji: '✌️' },
  { id: 'demo-15', title: 'Mennyország tourist', artists: 'Tankcsapda', albumName: 'Agyarország', year: 2001, c1: '#EB3349', c2: '#1A1230', emoji: '🔥' },
  { id: 'demo-16', title: 'Lose Yourself', artists: 'Eminem', albumName: '8 Mile', year: 2002, c1: '#485563', c2: '#29323C', emoji: '🎧' },
  { id: 'demo-17', title: 'Most múlik pontosan', artists: 'Quimby', albumName: 'Kilégzés', year: 2005, c1: '#FF2E93', c2: '#00E5FF', emoji: '🌙' },
  { id: 'demo-18', title: 'Pálinka dal', artists: 'Magna Cum Laude', albumName: 'Minden állomás', year: 2009, c1: '#FFB800', c2: '#C33764', emoji: '🍎' },
  { id: 'demo-19', title: 'Rolling in the Deep', artists: 'Adele', albumName: '21', year: 2010, c1: '#232526', c2: '#614385', emoji: '💿' },
  { id: 'demo-20', title: 'Waka Waka', artists: 'Shakira', albumName: 'Sale el Sol', year: 2010, c1: '#11998E', c2: '#FFB800', emoji: '⚽' },
  { id: 'demo-21', title: 'Gangnam Style', artists: 'PSY', albumName: 'PSY 6', year: 2012, c1: '#00E5FF', c2: '#FF2E93', emoji: '🕶️' },
  { id: 'demo-22', title: 'Get Lucky', artists: 'Daft Punk, Pharrell Williams', albumName: 'Random Access Memories', year: 2013, c1: '#FFB800', c2: '#1F1C2C', emoji: '🤖' },
  { id: 'demo-23', title: 'Rakpart', artists: 'Wellhello', albumName: 'Elnöki ügy', year: 2014, c1: '#00E5FF', c2: '#5614B0', emoji: '🌉' },
  { id: 'demo-24', title: 'Uptown Funk', artists: 'Mark Ronson, Bruno Mars', albumName: 'Uptown Special', year: 2014, c1: '#FF2E93', c2: '#FFB800', emoji: '🎺' },
  { id: 'demo-25', title: 'Valami van a levegőben', artists: 'Halott Pénz', albumName: 'Üzenet a jövőből', year: 2015, c1: '#6A11CB', c2: '#2575FC', emoji: '🎈' },
  { id: 'demo-26', title: 'Shape of You', artists: 'Ed Sheeran', albumName: '÷ (Divide)', year: 2017, c1: '#00B4DB', c2: '#0083B0', emoji: '➗' },
  { id: 'demo-27', title: 'Despacito', artists: 'Luis Fonsi, Daddy Yankee', albumName: 'Vida', year: 2017, c1: '#FF512F', c2: '#DD2476', emoji: '☀️' },
  { id: 'demo-28', title: 'Blinding Lights', artists: 'The Weeknd', albumName: 'After Hours', year: 2019, c1: '#FF2E93', c2: '#8B0000', emoji: '🌃' },
  { id: 'demo-29', title: 'Levitating', artists: 'Dua Lipa', albumName: 'Future Nostalgia', year: 2020, c1: '#C471F5', c2: '#FA71CD', emoji: '🪐' },
  { id: 'demo-30', title: 'Introvertált dal', artists: 'Azahriah', albumName: 'silbak', year: 2022, c1: '#00E5FF', c2: '#FF2E93', emoji: '🎭' },
  { id: 'demo-31', title: 'Flowers', artists: 'Miley Cyrus', albumName: 'Endless Summer Vacation', year: 2023, c1: '#FFB800', c2: '#FF2E93', emoji: '💐' },
  { id: 'demo-32', title: 'Espresso', artists: 'Sabrina Carpenter', albumName: 'Short n’ Sweet', year: 2024, c1: '#6F4E37', c2: '#00E5FF', emoji: '☕' },
  { id: 'demo-33', title: 'Kicsi, gyere velem rózsát szedni', artists: 'Cserháti Zsuzsa', albumName: 'Cserháti Zsuzsa', year: 1978, c1: '#FF2E93', c2: '#614385', emoji: '🌹' },
  { id: 'demo-34', title: 'Petróleumlámpa', artists: 'Omega', albumName: 'Éjszakai országút', year: 1970, c1: '#FFB800', c2: '#232526', emoji: '🏮' },
  { id: 'demo-35', title: 'Africa', artists: 'TOTO', albumName: 'Toto IV', year: 1982, c1: '#FF7A00', c2: '#00B4DB', emoji: '🌍' },
];

export const DEMO_TRACKS: Track[] = RAW_DEMO.map((item) => ({
  id: item.id,
  uri: `demo:track:${item.id}`,
  title: item.title,
  artists: item.artists,
  albumName: item.albumName,
  albumArtUrl: makeArtDataUri(item.c1, item.c2, item.emoji),
  releaseDate: String(item.year),
  year: item.year,
  originalYear: item.year,
  durationMs: 210000,
  isDemo: true,
}));
