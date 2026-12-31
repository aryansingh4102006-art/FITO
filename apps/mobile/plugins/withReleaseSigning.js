/**
 * Expo config plugin: sign Android release builds with FITO's own upload key instead of the
 * template's debug key, which Google Play rejects.
 *
 * The key never lives in the repository. Its location and passwords are read at build time from
 * environment variables, or from Gradle properties of the same names (for example in
 * ~/.gradle/gradle.properties, outside the repository):
 *
 *   FITO_UPLOAD_STORE_FILE      absolute path to the upload keystore
 *   FITO_UPLOAD_STORE_PASSWORD
 *   FITO_UPLOAD_KEY_ALIAS
 *   FITO_UPLOAD_KEY_PASSWORD
 *
 * When they are missing, the release signing config has no keystore and Gradle stops the release
 * build with an error, so a release can never be signed with the debug key by accident. Debug
 * builds are unchanged. EAS Build, if used, replaces this signing with its managed credentials.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// fito-release-signing';

const RELEASE_SIGNING_CONFIG = `        release { ${MARKER}
            def fitoSigning = { String name -> System.getenv(name) ?: findProperty(name) }
            if (fitoSigning('FITO_UPLOAD_STORE_FILE')) {
                storeFile file(fitoSigning('FITO_UPLOAD_STORE_FILE'))
                storePassword fitoSigning('FITO_UPLOAD_STORE_PASSWORD')
                keyAlias fitoSigning('FITO_UPLOAD_KEY_ALIAS')
                keyPassword fitoSigning('FITO_UPLOAD_KEY_PASSWORD')
            }
        }
`;

/** Rewrites app/build.gradle. Pure and idempotent; throws if the template no longer matches. */
function applyReleaseSigning(contents) {
  if (contents.includes(MARKER)) return contents;

  const debugConfig = /(signingConfigs \{\n\s*debug \{[^}]*\}\n)/;
  if (!debugConfig.test(contents)) {
    throw new Error('withReleaseSigning: signingConfigs.debug not found in app/build.gradle');
  }
  let next = contents.replace(debugConfig, `$1${RELEASE_SIGNING_CONFIG}`);

  const releaseUsesDebug =
    /(release \{\n(?:\s*\/\/[^\n]*\n)*\s*)signingConfig signingConfigs\.debug/;
  if (!releaseUsesDebug.test(next)) {
    throw new Error(
      'withReleaseSigning: release buildType signingConfig not found in app/build.gradle',
    );
  }
  next = next.replace(releaseUsesDebug, '$1signingConfig signingConfigs.release');
  return next;
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: only a Groovy app/build.gradle is supported');
    }
    mod.modResults.contents = applyReleaseSigning(mod.modResults.contents);
    return mod;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
