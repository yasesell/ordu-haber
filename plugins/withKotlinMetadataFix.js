// Firebase Android SDK'nın yeni sürümleri daha yeni bir Kotlin ile derlenmiş geliyor.
// Projenin Kotlin derleyicisi bu kütüphanelerin sürüm etiketini reddetmesin diye
// kontrolü atlar (yalnızca meta veri sürüm kontrolü; derlenen kod değişmez).
const { withProjectBuildGradle } = require('expo/config-plugins');

const SNIPPET = `
// ordu-haber: Firebase SDK Kotlin meta veri uyumu
allprojects {
    tasks.configureEach { t ->
        if (t.class.name.startsWith('org.jetbrains.kotlin.gradle.tasks.KotlinCompile')) {
            t.compilerOptions.freeCompilerArgs.add('-Xskip-metadata-version-check')
        }
    }
}
`;

module.exports = function withKotlinMetadataFix(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('-Xskip-metadata-version-check')) cfg.modResults.contents += SNIPPET;
    return cfg;
  });
};
