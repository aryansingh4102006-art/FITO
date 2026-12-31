const { describe, expect, it } = require('@jest/globals');
const { applyReleaseSigning } = require('../withReleaseSigning');

// The signing part of the Expo SDK 58 template's android/app/build.gradle.
const TEMPLATE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`;

const releaseBuildType = (gradle) => gradle.slice(gradle.indexOf('buildTypes'));

describe('withReleaseSigning', () => {
  it('signs release builds with the release config, never the debug key', () => {
    const out = applyReleaseSigning(TEMPLATE);
    const buildTypes = releaseBuildType(out);
    expect(buildTypes).toMatch(/release \{[\s\S]*signingConfig signingConfigs\.release/);
    expect(buildTypes.match(/signingConfig signingConfigs\.debug/g)).toHaveLength(1); // debug only
  });

  it('reads the upload key only from the environment or Gradle properties', () => {
    const out = applyReleaseSigning(TEMPLATE);
    for (const name of [
      'FITO_UPLOAD_STORE_FILE',
      'FITO_UPLOAD_STORE_PASSWORD',
      'FITO_UPLOAD_KEY_ALIAS',
      'FITO_UPLOAD_KEY_PASSWORD',
    ]) {
      expect(out).toContain(`fitoSigning('${name}')`);
    }
    expect(out).toContain('System.getenv(name) ?: findProperty(name)');
    // No keystore without FITO_UPLOAD_STORE_FILE, so Gradle refuses an unsigned release.
    expect(out).toMatch(/if \(fitoSigning\('FITO_UPLOAD_STORE_FILE'\)\) \{\s*storeFile/);
  });

  it('keeps the debug signing config unchanged', () => {
    const out = applyReleaseSigning(TEMPLATE);
    expect(out).toContain(`        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }`);
  });

  it('is idempotent', () => {
    const once = applyReleaseSigning(TEMPLATE);
    expect(applyReleaseSigning(once)).toBe(once);
  });

  it('fails loudly when the template no longer matches', () => {
    expect(() => applyReleaseSigning('android {}\n')).toThrow(/signingConfigs\.debug not found/);
    const noRelease = TEMPLATE.replace(
      /release \{[\s\S]*?minifyEnabled enableMinifyInReleaseBuilds\n        \}/,
      '',
    );
    expect(() => applyReleaseSigning(noRelease)).toThrow(/release buildType/);
  });
});
