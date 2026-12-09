# Speed Control – PolyTrack-mod (PolyModLoader)

Ändrar hastigheten på **din egen bil** i steg om 10 %.

| Tangent | Effekt |
|---------|--------|
| **K**   | −10 % (minst 10 %) |
| **L**   | +10 % (högst 500 %) |

Tangenterna kan bytas under *Settings → Controls → Speed Control*.
Uppe på skärmen visas aktuell nivå (t.ex. `Speed: 120%`). Spelet startar alltid på 100 %.

Fungerar med PolyTrack **0.6.3** (web.polymodloader.com).

## Så funkar det

Fysiken i PolyTrack körs i `polytrack_physics.wasm` och flyttar bilen fram ett tidssteg på
0,001 s per bildruta. Modden byter de konstanterna mot ett värde som modden styr och
sätter tidssteget till `0,001 × multiplikator`, men bara för din egen bil. Spökbilar (ghosts)
och verifiering av repriser körs som vanligt. Bilen kör samma väg som normalt men
multiplikatorn gånger snabbare. Hastighetsmätaren visar den verkliga farten.

## Publicera (för att få en URL)

PolyModLoader hämtar moddar från offentliga GitHub- eller Codeberg-repon via sitt CDN.

1. Skapa ett **offentligt** repo på GitHub, till exempel `polytrack-speedcontrol`.
2. Ladda upp de här filerna till repots rot med mappstrukturen kvar:
   ```
   manifest.json
   1.0.0/version.json
   1.0.0/main.mod.js
   ```
   (README.md är valfri.)
3. Mod-URL:en blir:
   ```
   https://cdn.polymodloader.com/gh/<ditt-github-namn>/polytrack-speedcontrol/main
   ```
   (Codeberg: byt `gh` mot `cb`.)

## Installera i spelet

1. Gå till https://web.polymodloader.com
2. Klicka på **Mods**, sedan **Add**, och klistra in URL:en. Låt versionen stå på *latest*.
3. Markera modden, klicka på **Load** och sedan på **Apply**.

## Bra att veta

- Modden markerar sig som *inte vanilla-kompatibel* (den ändrar fysiken).
- Rundor du kör med en annan nivå än 100 % godkänns inte på topplistor, eftersom servern spelar om rundan
  i normal hastighet. Sådana rundor kan också spelas upp fel som repris eller ghost.
- Väldigt höga nivåer (över ca 300 %) kan göra fysiken instabil, till exempel så att bilen åker igenom väggar.
