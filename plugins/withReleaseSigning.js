// Android sürüm derlemesini Google Cloud Secret Manager'dan gelen yükleme anahtarıyla imzalar.
// Derleme ortamında ORDU_KEYSTORE_PATH ve ORDU_KEYSTORE_PASSWORD yoksa (yerel geliştirme) deneme anahtarıyla imzalar.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            if (System.getenv('ORDU_KEYSTORE_PATH')) {
                storeFile file(System.getenv('ORDU_KEYSTORE_PATH'))
                storePassword System.getenv('ORDU_KEYSTORE_PASSWORD')
                keyAlias 'upload'
                keyPassword System.getenv('ORDU_KEYSTORE_PASSWORD')
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes("System.getenv('ORDU_KEYSTORE_PATH')")) return cfg;
    // signingConfigs { debug {...} } bloğunun hemen ardına release ekle
    src = src.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1${RELEASE_CONFIG}`);
    // release buildType: anahtar varsa onu, yoksa debug'ı kullan
    src = src.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig System.getenv('ORDU_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug`,
    );
    cfg.modResults.contents = src;
    return cfg;
  });
};
