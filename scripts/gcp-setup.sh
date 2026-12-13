#!/usr/bin/env bash
# Ordu Haber: Google Cloud tek seferlik kurulum (Cloud Shell'de çalıştırılır).
#  - github-deploy servis hesabı (yalnızca bu proje)
#  - GitHub Actions için anahtarsız giriş (Workload Identity Federation), yalnızca yasesell/ordu-haber deposu
#  - Android imza anahtarı: Cloud Shell'de rastgele şifreyle üretilir, Secret Manager'da saklanır, ekrana yazılmaz
set -u
P=orduhaber-99edd; REPO=yasesell/ordu-haber; SA=github-deploy@$P.iam.gserviceaccount.com
gcloud config set project $P -q 2>/dev/null
echo "== API'ler açılıyor (1-2 dk)"
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com secretmanager.googleapis.com \
  cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  eventarc.googleapis.com pubsub.googleapis.com cloudscheduler.googleapis.com firebasehosting.googleapis.com \
  firebaserules.googleapis.com firestore.googleapis.com fcm.googleapis.com \
  cloudresourcemanager.googleapis.com firebase.googleapis.com iam.googleapis.com logging.googleapis.com \
  firebaseinstallations.googleapis.com runtimeconfig.googleapis.com cloudbilling.googleapis.com serviceusage.googleapis.com
echo "== Servis hesabı"
gcloud iam service-accounts describe $SA >/dev/null 2>&1 || gcloud iam service-accounts create github-deploy --display-name="GitHub deploy (ordu-haber)"
for r in roles/editor roles/firebase.admin roles/cloudfunctions.admin roles/run.admin roles/iam.serviceAccountUser roles/secretmanager.secretAccessor roles/cloudscheduler.admin roles/serviceusage.serviceUsageAdmin; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=$r --condition=None -q >/dev/null && echo "  $r"
done
echo "== GitHub kimlik havuzu"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
gcloud iam workload-identity-pools providers describe ordu-haber --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc ordu-haber --location=global --workload-identity-pool=github \
    --display-name="ordu-haber deposu" --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
    --attribute-condition="assertion.repository=='$REPO'"
PN=$(gcloud projects describe $P --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" -q >/dev/null && echo "  depo bağlandı: $REPO"
echo "== Cloud Functions servis ajanları"
gcloud projects add-iam-policy-binding $P --member=serviceAccount:service-$PN@gcp-sa-pubsub.iam.gserviceaccount.com --role=roles/iam.serviceAccountTokenCreator --condition=None -q >/dev/null && echo "  pubsub tokenCreator"
gcloud projects add-iam-policy-binding $P --member=serviceAccount:$PN-compute@developer.gserviceaccount.com --role=roles/run.invoker --condition=None -q >/dev/null && echo "  compute run.invoker"
gcloud projects add-iam-policy-binding $P --member=serviceAccount:$PN-compute@developer.gserviceaccount.com --role=roles/eventarc.eventReceiver --condition=None -q >/dev/null && echo "  compute eventReceiver"
echo "== İmza anahtarı"
if gcloud secrets describe android-upload-keystore >/dev/null 2>&1; then
  echo "  zaten var, dokunulmadı"
else
  D=$(mktemp -d); PW=$(openssl rand -hex 16)
  keytool -genkeypair -storetype PKCS12 -keystore "$D/upload.jks" -alias upload -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PW" -keypass "$PW" -dname "CN=Ordu Haber, O=Ordu Haber, L=Ordu, C=TR" >/dev/null 2>&1
  base64 -w0 "$D/upload.jks" | gcloud secrets create android-upload-keystore --data-file=- --replication-policy=user-managed --locations=europe-west3 >/dev/null
  printf %s "$PW" | gcloud secrets create android-upload-password --data-file=- --replication-policy=user-managed --locations=europe-west3 >/dev/null
  keytool -list -v -keystore "$D/upload.jks" -storepass "$PW" 2>/dev/null | grep -E "SHA1:|SHA256:"
  rm -rf "$D"; unset PW
fi
echo "== SONUÇ"
echo "PROVIDER=projects/$PN/locations/global/workloadIdentityPools/github/providers/ordu-haber"
echo "SA=$SA"
echo "TAMAMLANDI"
