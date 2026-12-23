/**
 * The camera and photo-library explanations in app.json are what iOS shows when it asks for
 * permission, so they must name every feature that uses them: the AI food scanner, the AI body
 * scan and progress photos. FITO takes still photos only and does not use Face ID, so it must not
 * declare microphone or Face ID use.
 */
import appJson from '../../../app.json';

type PluginEntry = string | [string, Record<string, unknown>];

const plugins = appJson.expo.plugins as PluginEntry[];

function pluginOptions(name: string): Record<string, unknown> {
  const entry = plugins.find((p) => (Array.isArray(p) ? p[0] === name : p === name));
  if (!entry) throw new Error(`${name} is not configured`);
  return Array.isArray(entry) ? entry[1] : {};
}

const FEATURES = [/AI food scanner/, /AI body scan/, /progress photos/];

describe('app.json permission explanations', () => {
  const camera = pluginOptions('expo-camera');
  const picker = pluginOptions('expo-image-picker');

  it('names every feature that uses the camera', () => {
    for (const feature of FEATURES) expect(camera.cameraPermission).toMatch(feature);
  });

  it('names every feature that uses the photo library', () => {
    for (const feature of FEATURES) expect(picker.photosPermission).toMatch(feature);
  });

  it('gives the same camera explanation in both plugins (they set the same iOS key)', () => {
    expect(picker.cameraPermission).toBe(camera.cameraPermission);
  });

  it('declares no microphone or Face ID use', () => {
    expect(camera.microphonePermission).toBe(false);
    expect(camera.recordAudioAndroid).toBe(false);
    expect(picker.microphonePermission).toBe(false);
    expect(pluginOptions('expo-secure-store').faceIDPermission).toBe(false);
  });
});
