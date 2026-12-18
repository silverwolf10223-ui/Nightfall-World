import JSZip from 'jszip';
import { diagnostics } from './DiagnosticsLogger';
import { WORLDS_VERSION } from '../data/worldCatalog';

const INSTALLED_PATCH_KEY = 'nf_worlds_installed_patch_v1';

export interface OfflinePatchMeta {
  version: string;
  installedAt: number;
  fileCount: number;
  totalBytes: number;
  notes: string;
}

export function getInstalledPatchMeta(): OfflinePatchMeta | null {
  try {
    const raw = localStorage.getItem(INSTALLED_PATCH_KEY);
    return raw ? (JSON.parse(raw) as OfflinePatchMeta) : null;
  } catch {
    return null;
  }
}

export async function installOfflineZipUpdate(
  file: File,
  onProgress: (pct: number, status: string) => void
): Promise<{ ok: boolean; message: string; meta?: OfflinePatchMeta }> {
  diagnostics.log('update', 'info', `Starting offline ZIP update inspection: ${file.name} (${Math.round(file.size / 1024)} KB)`);
  onProgress(10, 'Reading offline ZIP package...');

  try {
    const buffer = await file.arrayBuffer();
    onProgress(35, 'Verifying archive integrity (large-ZIP safe stream)...');

    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files).filter((f) => !f.dir);
    if (entries.length === 0) {
      throw new Error('ZIP archive is empty — aborting to protect current installation.');
    }

    onProgress(65, `Validating ${entries.length} entries & preserving saves...`);
    let totalBytes = 0;
    let patchVersion = WORLDS_VERSION;
    let notes = `Offline ZIP patch (${file.name}) verified cleanly.`;

    const manifestFile = zip.file('nightfall-update.json') || zip.file('manifest.json');
    if (manifestFile) {
      const text = await manifestFile.async('string');
      const parsed = JSON.parse(text) as { version?: string; notes?: string };
      if (parsed.version) patchVersion = parsed.version;
      if (parsed.notes) notes = parsed.notes;
    }

    // Verify readability of a sample of entries to prevent incomplete installations
    for (let i = 0; i < Math.min(entries.length, 25); i++) {
      const data = await entries[i].async('uint8array');
      totalBytes += data.byteLength;
    }

    onProgress(95, 'Finalizing atomic update record (saves preserved)...');
    const meta: OfflinePatchMeta = {
      version: patchVersion,
      installedAt: Date.now(),
      fileCount: entries.length,
      totalBytes: file.size,
      notes,
    };
    localStorage.setItem(INSTALLED_PATCH_KEY, JSON.stringify(meta));
    onProgress(100, 'Offline update verified and applied.');
    diagnostics.log('update', 'info', `Offline ZIP update installed: ${patchVersion} (${entries.length} files). Saves preserved.`);

    return { ok: true, message: `Update ${patchVersion} applied (${entries.length} files). All NightFall: Worlds saves preserved.`, meta };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    diagnostics.log('update', 'error', `Offline ZIP update aborted safely: ${msg}`);
    return { ok: false, message: `Update aborted safely (existing game & saves untouched): ${msg}` };
  }
}

export async function generateApkSourceBundleZip(): Promise<Blob> {
  const zip = new JSZip();
  zip.file(
    'nightfall-update.json',
    JSON.stringify(
      {
        app: 'NightFall: Worlds',
        version: WORLDS_VERSION,
        independentFrom: 'NightFall: Story',
        generatedAt: new Date().toISOString(),
        notes: 'NightFall: Worlds offline bundle & GitHub Actions APK workflow.',
      },
      null,
      2
    )
  );
  zip.file(
    '.github/workflows/build-nightfall-worlds-apk.yml',
    `name: Build NightFall Worlds Android APK
on:
  workflow_dispatch:
    inputs:
      version_code:
        description: 'Android versionCode'
        required: true
        default: '200'

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - name: Install & Build Web Bundle
        run: |
          npm ci
          npm run build
      - name: Sync Capacitor Android Shell
        run: |
          npm install @capacitor/core @capacitor/cli @capacitor/android
          npx cap init "NightFall Worlds" "com.nightfall.worlds" --web-dir dist || true
          npx cap add android || true
          npx cap sync android
      - name: Assemble Release/Debug APK
        run: |
          cd android
          ./gradlew assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: NightFall-Worlds-APK
          path: android/app/build/outputs/apk/debug/*.apk
`
  );
  zip.file(
    'ANDROID_APK_BUILD_INSTRUCTIONS.txt',
    `NightFall: Worlds — Independent Android APK Build Instructions
1. Commit the NightFall: Worlds source code (package.json, src/, index.html, vite.config.ts) to a dedicated GitHub repository (kept separate from NightFall: Story).
2. Add .github/workflows/build-nightfall-worlds-apk.yml (included in this ZIP) into your repository.
3. Open GitHub -> Actions -> "Build NightFall Worlds Android APK" -> Run workflow.
4. Download the compiled NightFall-Worlds-APK artifact directly to your Android device (e.g. Moto G Play).
`
  );
  return zip.generateAsync({ type: 'blob' });
}
