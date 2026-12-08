// Supabase Auth e-posta şablonlarını üretir: public/email-templates/{confirmation,recovery,email_change}.html
// ve konu satırları (email-templates/subjects.env). Çalıştırma: node scripts/gen-email-templates.mjs
//
// Auth (GoTrue) şablonu adresten okur ve Go şablonu olarak işler. Dil, kullanıcının hesap bilgisindeki
// user_metadata.language alanından gelir (uygulama kayıtta ve dil değişince yazar); yoksa İngilizce.
// Sunucuda Coolify ortam değişkenleri:
//   MAILER_TEMPLATES_CONFIRMATION=https://<site>/email-templates/confirmation.html  (recovery, email_change aynı)
//   MAILER_SUBJECTS_CONFIRMATION=<subjects.env'deki satır>                          (recovery, email_change aynı)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "email-templates");

const LANGS = ["en", "tr", "de", "fr", "it", "es", "pt", "zh", "ru", "ar"];

// {email}: yeni e-posta adresi (yalnızca email_change)
const T = {
  confirmation: {
    subject: {
      en: "Confirm your Savoop account", tr: "Savoop hesabını onayla", de: "Bestätige dein Savoop-Konto",
      fr: "Confirmez votre compte Savoop", it: "Conferma il tuo account Savoop", es: "Confirma tu cuenta de Savoop",
      pt: "Confirme sua conta do Savoop", zh: "确认你的 Savoop 账户", ru: "Подтвердите аккаунт Savoop", ar: "أكّد حسابك في Savoop",
    },
    heading: {
      en: "Confirm your email", tr: "E-postanı onayla", de: "Bestätige deine E-Mail-Adresse", fr: "Confirmez votre e-mail",
      it: "Conferma la tua email", es: "Confirma tu correo", pt: "Confirme seu e-mail", zh: "确认你的邮箱",
      ru: "Подтвердите адрес эл. почты", ar: "أكّد بريدك الإلكتروني",
    },
    body: {
      en: "Thanks for signing up for Savoop. Tap the button below to confirm your email address and start using your account.",
      tr: "Savoop'a kaydolduğun için teşekkürler. E-posta adresini onaylayıp hesabını kullanmaya başlamak için aşağıdaki düğmeye dokun.",
      de: "Danke für deine Anmeldung bei Savoop. Tippe auf die Schaltfläche unten, um deine E-Mail-Adresse zu bestätigen und dein Konto zu nutzen.",
      fr: "Merci de vous être inscrit à Savoop. Appuyez sur le bouton ci-dessous pour confirmer votre adresse e-mail et commencer à utiliser votre compte.",
      it: "Grazie per esserti registrato a Savoop. Tocca il pulsante qui sotto per confermare il tuo indirizzo email e iniziare a usare il tuo account.",
      es: "Gracias por registrarte en Savoop. Toca el botón de abajo para confirmar tu correo y empezar a usar tu cuenta.",
      pt: "Obrigado por se cadastrar no Savoop. Toque no botão abaixo para confirmar seu e-mail e começar a usar sua conta.",
      zh: "感谢注册 Savoop。点按下方按钮确认你的邮箱地址，即可开始使用账户。",
      ru: "Спасибо за регистрацию в Savoop. Нажмите кнопку ниже, чтобы подтвердить адрес эл. почты и начать пользоваться аккаунтом.",
      ar: "شكرًا لتسجيلك في Savoop. اضغط على الزر أدناه لتأكيد بريدك الإلكتروني والبدء في استخدام حسابك.",
    },
    button: {
      en: "Confirm email", tr: "E-postamı onayla", de: "E-Mail bestätigen", fr: "Confirmer l’e-mail", it: "Conferma email",
      es: "Confirmar correo", pt: "Confirmar e-mail", zh: "确认邮箱", ru: "Подтвердить", ar: "تأكيد البريد",
    },
    ignore: {
      en: "If you didn’t create a Savoop account, you can ignore this email.",
      tr: "Savoop hesabı oluşturmadıysan bu e-postayı yok sayabilirsin.",
      de: "Wenn du kein Savoop-Konto erstellt hast, kannst du diese E-Mail ignorieren.",
      fr: "Si vous n’avez pas créé de compte Savoop, vous pouvez ignorer cet e-mail.",
      it: "Se non hai creato un account Savoop, puoi ignorare questa email.",
      es: "Si no creaste una cuenta de Savoop, puedes ignorar este correo.",
      pt: "Se você não criou uma conta no Savoop, pode ignorar este e-mail.",
      zh: "如果你没有创建 Savoop 账户，可以忽略这封邮件。",
      ru: "Если вы не создавали аккаунт Savoop, просто проигнорируйте это письмо.",
      ar: "إذا لم تنشئ حسابًا في Savoop، يمكنك تجاهل هذه الرسالة.",
    },
  },
  recovery: {
    subject: {
      en: "Reset your Savoop password", tr: "Savoop şifreni sıfırla", de: "Setze dein Savoop-Passwort zurück",
      fr: "Réinitialisez votre mot de passe Savoop", it: "Reimposta la password di Savoop", es: "Restablece tu contraseña de Savoop",
      pt: "Redefina sua senha do Savoop", zh: "重置你的 Savoop 密码", ru: "Сброс пароля Savoop", ar: "إعادة تعيين كلمة مرور Savoop",
    },
    heading: {
      en: "Reset your password", tr: "Şifreni sıfırla", de: "Passwort zurücksetzen", fr: "Réinitialisez votre mot de passe",
      it: "Reimposta la password", es: "Restablece tu contraseña", pt: "Redefina sua senha", zh: "重置密码",
      ru: "Сброс пароля", ar: "إعادة تعيين كلمة المرور",
    },
    body: {
      en: "We received a request to reset your Savoop password. Tap the button below to choose a new one.",
      tr: "Savoop şifreni sıfırlama isteği aldık. Yeni bir şifre belirlemek için aşağıdaki düğmeye dokun.",
      de: "Wir haben eine Anfrage zum Zurücksetzen deines Savoop-Passworts erhalten. Tippe auf die Schaltfläche unten, um ein neues festzulegen.",
      fr: "Nous avons reçu une demande de réinitialisation de votre mot de passe Savoop. Appuyez sur le bouton ci-dessous pour en choisir un nouveau.",
      it: "Abbiamo ricevuto una richiesta di reimpostare la password di Savoop. Tocca il pulsante qui sotto per sceglierne una nuova.",
      es: "Recibimos una solicitud para restablecer tu contraseña de Savoop. Toca el botón de abajo para elegir una nueva.",
      pt: "Recebemos um pedido para redefinir sua senha do Savoop. Toque no botão abaixo para escolher uma nova.",
      zh: "我们收到了重置你 Savoop 密码的请求。点按下方按钮设置新密码。",
      ru: "Мы получили запрос на сброс пароля Savoop. Нажмите кнопку ниже, чтобы задать новый.",
      ar: "تلقّينا طلبًا لإعادة تعيين كلمة مرور Savoop. اضغط على الزر أدناه لاختيار كلمة مرور جديدة.",
    },
    button: {
      en: "Choose a new password", tr: "Yeni şifre belirle", de: "Neues Passwort festlegen", fr: "Choisir un nouveau mot de passe",
      it: "Scegli una nuova password", es: "Elegir nueva contraseña", pt: "Escolher nova senha", zh: "设置新密码",
      ru: "Задать новый пароль", ar: "اختيار كلمة مرور جديدة",
    },
    ignore: {
      en: "If you didn’t ask for this, you can ignore this email; your password stays the same.",
      tr: "Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; şifren değişmez.",
      de: "Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren; dein Passwort bleibt unverändert.",
      fr: "Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail ; votre mot de passe reste inchangé.",
      it: "Se non l’hai richiesto tu, puoi ignorare questa email; la password resta invariata.",
      es: "Si no lo pediste, puedes ignorar este correo; tu contraseña no cambia.",
      pt: "Se você não pediu isso, pode ignorar este e-mail; sua senha continua a mesma.",
      zh: "如果这不是你本人的请求，可以忽略这封邮件，密码不会改变。",
      ru: "Если вы не запрашивали сброс, проигнорируйте это письмо — пароль останется прежним.",
      ar: "إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة؛ ستبقى كلمة المرور كما هي.",
    },
  },
  email_change: {
    subject: {
      en: "Confirm your new email address", tr: "Yeni e-posta adresini onayla", de: "Bestätige deine neue E-Mail-Adresse",
      fr: "Confirmez votre nouvelle adresse e-mail", it: "Conferma il nuovo indirizzo email", es: "Confirma tu nuevo correo",
      pt: "Confirme seu novo e-mail", zh: "确认你的新邮箱地址", ru: "Подтвердите новый адрес эл. почты", ar: "أكّد بريدك الإلكتروني الجديد",
    },
    heading: {
      en: "Confirm your new email", tr: "Yeni e-postanı onayla", de: "Neue E-Mail-Adresse bestätigen", fr: "Confirmez votre nouvel e-mail",
      it: "Conferma la nuova email", es: "Confirma tu nuevo correo", pt: "Confirme seu novo e-mail", zh: "确认新邮箱",
      ru: "Подтвердите новый адрес", ar: "أكّد بريدك الجديد",
    },
    body: {
      en: "Tap the button below to make {email} the email address of your Savoop account.",
      tr: "Savoop hesabının e-posta adresini {email} olarak değiştirmek için aşağıdaki düğmeye dokun.",
      de: "Tippe auf die Schaltfläche unten, um {email} als E-Mail-Adresse deines Savoop-Kontos festzulegen.",
      fr: "Appuyez sur le bouton ci-dessous pour définir {email} comme adresse e-mail de votre compte Savoop.",
      it: "Tocca il pulsante qui sotto per impostare {email} come indirizzo email del tuo account Savoop.",
      es: "Toca el botón de abajo para que {email} sea el correo de tu cuenta de Savoop.",
      pt: "Toque no botão abaixo para definir {email} como o e-mail da sua conta do Savoop.",
      zh: "点按下方按钮，将 {email} 设为你 Savoop 账户的邮箱地址。",
      ru: "Нажмите кнопку ниже, чтобы сделать {email} адресом эл. почты вашего аккаунта Savoop.",
      ar: "اضغط على الزر أدناه لجعل {email} عنوان البريد الإلكتروني لحسابك في Savoop.",
    },
    button: {
      en: "Confirm new email", tr: "Yeni e-postamı onayla", de: "Neue E-Mail bestätigen", fr: "Confirmer le nouvel e-mail",
      it: "Conferma nuova email", es: "Confirmar nuevo correo", pt: "Confirmar novo e-mail", zh: "确认新邮箱",
      ru: "Подтвердить новый адрес", ar: "تأكيد البريد الجديد",
    },
    ignore: {
      en: "If you didn’t ask for this change, ignore this email and your account stays as it is.",
      tr: "Bu değişikliği sen istemediysen bu e-postayı yok say; hesabın olduğu gibi kalır.",
      de: "Wenn du diese Änderung nicht angefordert hast, ignoriere diese E-Mail; dein Konto bleibt unverändert.",
      fr: "Si vous n’avez pas demandé ce changement, ignorez cet e-mail ; votre compte reste inchangé.",
      it: "Se non hai richiesto questa modifica, ignora questa email; il tuo account resta com’è.",
      es: "Si no pediste este cambio, ignora este correo y tu cuenta seguirá igual.",
      pt: "Se você não pediu essa alteração, ignore este e-mail e sua conta continua como está.",
      zh: "如果这不是你本人的更改请求，请忽略这封邮件，账户不会有任何变化。",
      ru: "Если вы не запрашивали это изменение, проигнорируйте письмо — аккаунт останется прежним.",
      ar: "إذا لم تطلب هذا التغيير، تجاهل هذه الرسالة وسيبقى حسابك كما هو.",
    },
  },
};

const LINK = {
  en: "If the button doesn’t work, copy this link into your browser:",
  tr: "Düğme çalışmazsa bu bağlantıyı tarayıcına kopyala:",
  de: "Falls die Schaltfläche nicht funktioniert, kopiere diesen Link in deinen Browser:",
  fr: "Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :",
  it: "Se il pulsante non funziona, copia questo link nel browser:",
  es: "Si el botón no funciona, copia este enlace en tu navegador:",
  pt: "Se o botão não funcionar, copie este link no seu navegador:",
  zh: "如果按钮无法使用，请将此链接复制到浏览器中：",
  ru: "Если кнопка не работает, скопируйте эту ссылку в браузер:",
  ar: "إذا لم يعمل الزر، انسخ هذا الرابط إلى متصفحك:",
};

const HTML_LANG = { en: "en", tr: "tr", de: "de", fr: "fr", it: "it", es: "es", pt: "pt-BR", zh: "zh-Hans", ru: "ru", ar: "ar" };

// Go şablonu: kullanıcının dili, yoksa İngilizce. Eksik anahtar boş döner, "or" İngilizceye düşer.
const LANG_VAR = '{{ $l := or .Data.language "en" }}';

/** Dile göre dallanan Go şablonu parçası; İngilizce son "else" */
function branch(render) {
  const others = LANGS.filter((l) => l !== "en");
  return others.map((l, i) => `{{ ${i === 0 ? "if" : "else if"} eq $l "${l}" }}${render(l)}`).join("") + `{{ else }}${render("en")}{{ end }}`;
}

/**
 * Konu satırı ortam değişkenine girer: Coolify / docker compose "$" ve çift tırnağı yorumlayabileceği için
 * değişken ve çift tırnak yok; Go şablonunun ters tırnaklı dizgileri kullanılır.
 */
function subjectTemplate(subject) {
  const cond = (l) => `eq (or .Data.language \`en\`) \`${l}\``;
  const others = LANGS.filter((l) => l !== "en");
  for (const l of LANGS) if (/[`$"]/.test(subject[l])) throw new Error(`konu ${l}: izin verilmeyen karakter`);
  return others.map((l, i) => `{{ ${i === 0 ? "if" : "else if"} ${cond(l)} }}${subject[l]}`).join("") + `{{ else }}${subject.en}{{ end }}`;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function page(kind) {
  const t = T[kind];
  const text = (key, l) => esc(t[key][l]).replace("{email}", "<strong>{{ .NewEmail }}</strong>");
  const body = (l) => `
<html lang="${HTML_LANG[l]}" dir="${l === "ar" ? "rtl" : "ltr"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(t.subject[l])}</title></head>
<body style="margin:0;padding:0;background:#F3F6F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'PingFang SC','Noto Sans Arabic',sans-serif;color:#0A0F14;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6F6;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:20px;padding:32px;text-align:${l === "ar" ? "right" : "left"};">
        <tr><td style="font-size:22px;font-weight:700;color:#2E6F73;letter-spacing:-0.3px;padding-bottom:24px;">Savoop</td></tr>
        <tr><td style="font-size:20px;font-weight:700;padding-bottom:12px;">${text("heading", l)}</td></tr>
        <tr><td style="font-size:16px;line-height:24px;color:#33404A;padding-bottom:24px;">${text("body", l)}</td></tr>
        <tr><td style="padding-bottom:24px;">
          <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#2E6F73;color:#FFFFFF;text-decoration:none;font-size:16px;font-weight:600;padding:14px 24px;border-radius:12px;">${text("button", l)}</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:20px;color:#5C6B75;padding-bottom:8px;">${esc(LINK[l])}</td></tr>
        <tr><td style="font-size:13px;line-height:20px;word-break:break-all;padding-bottom:24px;" dir="ltr"><a href="{{ .ConfirmationURL }}" style="color:#2E6F73;">{{ .ConfirmationURL }}</a></td></tr>
        <tr><td style="font-size:13px;line-height:20px;color:#5C6B75;border-top:1px solid #E3E8EA;padding-top:16px;">${text("ignore", l)}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return `<!DOCTYPE html>${LANG_VAR}${branch(body)}\n`;
}

mkdirSync(out, { recursive: true });
const subjects = [];
for (const kind of Object.keys(T)) {
  writeFileSync(join(out, `${kind}.html`), page(kind));
  subjects.push(`MAILER_SUBJECTS_${kind.toUpperCase()}=${subjectTemplate(T[kind].subject)}`);
}
writeFileSync(join(root, "scripts", "email-subjects.env"), subjects.join("\n") + "\n");
console.log(`${Object.keys(T).length} şablon: ${out}`);
