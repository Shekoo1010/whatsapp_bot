/**
 * 🔊 .ستيكر — ستيكر متحرك بصوت (مبني على نظام مشروع Sabito-Sensei)
 *
 * واتساب يمثّل الستيكر الصوتي كرسالة StickerMessage فيها AudioMessage في الحقل 26،
 * وكلها داخل FutureProofMessage في الحقل 134 من Message:
 *
 *   Message
 *    └─ 134 FutureProofMessage
 *         └─ 1 Message
 *              └─ 26 StickerMessage (WebP متحرك)
 *                   └─ 26 AudioMessage (Ogg/Opus + streamingSidecar)
 *
 * الحقلان غير موجودين في protobuf الخاص بـ Baileys، فنبني البايتات يدوياً ونضيفها
 * عبر encoder معدّل. الصيغة مأخوذة بالهندسة العكسية من تطبيق واتساب وقد تتغير مستقبلاً.
 *
 * هذا الملف مستقل تماماً: لا يلمس .س ولا sendStickerSafe، ولا يغيّر أي رسالة أخرى.
 * (يتم تحميل Baileys عند أول استخدام فقط.)
 */
const { createCipheriv, createHash, createHmac, timingSafeEqual } = require('crypto')
const { execFile } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const FIELD_STICKER = 26 // Message.stickerMessage
const FIELD_STICKER_AUDIO = 26 // StickerMessage.<audio>
const FIELD_SOUND_WRAPPER = 134 // Message.<FutureProofMessage للستيكر الصوتي>
const FIELD_FUTURE_PROOF_MESSAGE = 1
const SIDECAR_CHUNK = 64 * 1024

const MAX_SOUND_SECONDS = 30
const MAX_AUDIO_BYTES = Math.max(256000, MAX_SOUND_SECONDS * 12000)
// حد صورة الستيكر الصوتي: ما فوق ~1MiB يشتغل الصوت وتختفي الصورة (قيس في مشروع Sabito)
const MAX_SOUND_STICKER_BYTES = 1000000

// 🔒 قفل لكل مستخدم: ستيكر صوتي واحد في نفس الوقت
const locks = new Set()

let _ffmpegBin
function ffmpegBin() {
    if (_ffmpegBin) return _ffmpegBin
    try { _ffmpegBin = require('ffmpeg-static') } catch (_) { _ffmpegBin = null }
    return (_ffmpegBin = _ffmpegBin || 'ffmpeg')
}

const baileys = () => require('@whiskeysockets/baileys')

// ───────────────────────── protobuf يدوي ─────────────────────────

function varint(value) {
    const bytes = []
    do {
        let byte = value % 128
        value = Math.floor(value / 128)
        if (value) byte |= 0x80
        bytes.push(byte)
    } while (value)
    return Buffer.from(bytes)
}

// حقل protobuf من نوع length-delimited (wire type 2)
function lengthField(field, payload) {
    return Buffer.concat([varint(field * 8 + 2), varint(payload.length), payload])
}

// بايتات FutureProofMessage اللي تروح في الحقل 134
function buildSoundStickerWrapper(sticker, audio) {
    const { proto } = baileys()
    const stickerBytes = Buffer.concat([
        proto.Message.StickerMessage.encode(sticker).finish(),
        lengthField(FIELD_STICKER_AUDIO, proto.Message.AudioMessage.encode(audio).finish())
    ])
    const innerMessage = lengthField(FIELD_STICKER, stickerBytes)
    return lengthField(FIELD_FUTURE_PROOF_MESSAGE, innerMessage)
}

// Symbol قابل للعدّ: ينجو من { ...message } داخل Baileys. protobufjs يتجاهل مفاتيح Symbol.
const SOUND_STICKER_BYTES = Symbol.for('bot.soundSticker.wrapper')

let encoderInstalled = false
// يستبدل proto.Message.encode بنسخة ترسل الغلاف 134 بدل الحقل 26 للرسائل الموسومة فقط.
// باقي الرسائل تمر على الأصلية كما هي.
function installSoundStickerEncoder() {
    if (encoderInstalled) return
    const { proto } = baileys()
    const original = proto.Message.encode
    const patched = function encode(message, writer) {
        const wrapper = message && message[SOUND_STICKER_BYTES]
        if (!wrapper) return original.call(proto.Message, message, writer)
        // stickerMessage يبقى بالكائن فقط ليحدد Baileys mediatype="sticker" بالـ stanza
        const { stickerMessage: _visibleOnlyToBaileys, ...rest } = message
        const out = original.call(proto.Message, rest, writer)
        out.uint32(FIELD_SOUND_WRAPPER * 8 + 2).bytes(wrapper)
        return out
    }
    proto.Message.encode = patched
    encoderInstalled = true
}

// ───────────────────────── الصوت: streamingSidecar ─────────────────────────

// HKDF يدوي احتياطي (لو getMediaKeys غير مصدّرة في نسخة Baileys): info = "WhatsApp Audio Keys"
async function mediaKeys(mediaKey) {
    const { getMediaKeys } = baileys()
    if (typeof getMediaKeys === 'function') return getMediaKeys(Buffer.from(mediaKey), 'audio')
    const expanded = Buffer.from(require('crypto').hkdfSync('sha256', Buffer.from(mediaKey), Buffer.alloc(32), 'WhatsApp Audio Keys', 112))
    return { iv: expanded.subarray(0, 16), cipherKey: expanded.subarray(16, 48), macKey: expanded.subarray(48, 80) }
}

// HMAC-SHA256 مقتطع إلى 10 بايت لكل كتلة 64KiB من الملف المشفّر، متسلسل مع الـ16 بايت السابقة.
// نعيد التشفير بنفس mediaKey ونتأكد من الهاش قبل الاعتماد على النتيجة.
async function createStreamingSidecar(audio, mediaKey, fileEncSha256) {
    const { iv, cipherKey, macKey } = await mediaKeys(mediaKey)
    if (!iv || !cipherKey || !macKey) throw new Error('تعذر اشتقاق مفاتيح الصوت')
    const cipher = createCipheriv('aes-256-cbc', cipherKey, iv)
    const encrypted = Buffer.concat([cipher.update(audio), cipher.final()])
    const mac = createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10)
    const hash = createHash('sha256').update(encrypted).update(mac).digest()
    if (hash.length !== fileEncSha256.length || !timingSafeEqual(hash, Buffer.from(fileEncSha256))) {
        throw new Error('الصوت المشفّر لا يطابق ما رُفع للسيرفر')
    }
    const parts = []
    for (let start = 0; start < encrypted.length; start += SIDECAR_CHUNK) {
        const previous = start === 0 ? iv : encrypted.subarray(start - 16, start)
        const chunk = encrypted.subarray(start, start + SIDECAR_CHUNK)
        parts.push(createHmac('sha256', macKey).update(previous).update(chunk).digest().subarray(0, 10))
    }
    return Buffer.concat(parts)
}

const uploadOptions = sock => ({ upload: sock.waUploadToServer, mediaUploadTimeoutMs: 60000 })

async function uploadStickerAudio(sock, audio) {
    const { prepareWAMessageMedia } = baileys()
    const sound = await prepareWAMessageMedia({ audio, mimetype: 'audio/ogg; codecs=opus', seconds: 1 }, uploadOptions(sock))
    const audioMessage = sound.audioMessage
    if (!audioMessage || !audioMessage.mediaKey || !audioMessage.fileEncSha256) throw new Error('فشل تجهيز صوت الستيكر')
    audioMessage.streamingSidecar = await createStreamingSidecar(audio, audioMessage.mediaKey, audioMessage.fileEncSha256)
    return audioMessage
}

// يرفع الوسائط (الصورة والصوت معاً)، يبني الرسالة الصوتية ويرسلها
async function sendSoundSticker(sock, jid, { sticker, audio, durationMs, quoted }) {
    if (!sock.user || !sock.user.id) throw new Error('السوكت غير مصادق بعد')
    const { prepareWAMessageMedia, generateWAMessageFromContent } = baileys()
    const [visual, audioMessage] = await Promise.all([
        prepareWAMessageMedia({ sticker, isAnimated: true, width: 512, height: 512 }, uploadOptions(sock)),
        uploadStickerAudio(sock, audio)
    ])
    if (!visual.stickerMessage) throw new Error('فشل تجهيز صورة الستيكر')
    audioMessage.seconds = Math.max(1, Math.ceil(durationMs / 1000))

    const message = generateWAMessageFromContent(jid, visual, { userJid: sock.user.id, quoted })
    const content = message.message
    if (!content || !content.stickerMessage || !message.key.id) throw new Error('فشل تركيب الرسالة')
    content.stickerMessage.isAnimated = true
    content[SOUND_STICKER_BYTES] = buildSoundStickerWrapper(content.stickerMessage, audioMessage)

    installSoundStickerEncoder()
    await sock.relayMessage(jid, content, { messageId: message.key.id })
    return message.key.id
}

// ───────────────────────── ffmpeg: الصوت ومدة الستيكر ─────────────────────────

function run(args, timeout = 60000) {
    return new Promise((resolve, reject) => {
        execFile(ffmpegBin(), args, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) { err.stderr = stderr; return reject(err) }
            resolve({ stdout, stderr })
        })
    })
}

// هل في الملف مسار صوت؟ (ffmpeg -i يطبع المسارات على stderr ويرجع خطأ لأنه بلا مخرج؛ نتجاهله)
function hasAudioTrack(input) {
    return new Promise(resolve => {
        execFile(ffmpegBin(), ['-hide_banner', '-i', input], { timeout: 15000 }, (_err, _out, stderr) => {
            resolve(/Stream #\d+:\d+.*Audio:/.test(String(stderr || '')))
        })
    })
}

// مدة WebP المتحرك بالملي ثانية: مجموع مدد إطارات ANMF (3 بايت little-endian عند الإزاحة 12 من الحمولة)
function webpDurationMs(webp) {
    let offset = 12, total = 0
    while (offset + 8 <= webp.length) {
        const type = webp.toString('ascii', offset, offset + 4)
        const size = webp.readUInt32LE(offset + 4)
        if (type === 'ANMF' && offset + 8 + 15 <= webp.length) total += webp.readUIntLE(offset + 8 + 12, 3)
        offset += 8 + size + (size % 2)
    }
    return total
}

// يستخرج الصوت: Ogg/Opus مونو 48kHz (صيغة الرسائل الصوتية، تشتغل على كل الأجهزة)
// مع fade قصير بالأطراف حتى لا يطقطق عند التكرار.
// aresample first_pts=0: الـ Ogg لازم يبدأ من الصفر وإلا بعض الأجهزة ترفض تشغيله.
async function extractStickerAudio(input, seconds, output) {
    const secs = Math.min(MAX_SOUND_SECONDS, Math.max(0.2, seconds))
    const fadeOut = Math.max(0, secs - 0.12).toFixed(3)
    await run([
        '-y', '-loglevel', 'error',
        '-t', secs.toFixed(3), '-i', input,
        '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', '48000',
        '-af', `aresample=async=1:first_pts=0,afade=t=in:d=0.02,afade=t=out:st=${fadeOut}:d=0.12`,
        '-c:a', 'libopus', '-b:a', '64k', '-application', 'audio', '-map_metadata', '-1', '-f', 'ogg', output
    ])
    const audio = await fs.promises.readFile(output)
    if (!audio.length) throw new Error('الصوت خرج فارغاً')
    if (audio.length > MAX_AUDIO_BYTES) throw new Error('الصوت كبير جداً')
    return audio
}

function tmpName(ext) {
    return path.join(os.tmpdir(), `ss_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`)
}

module.exports = {
    locks,
    MAX_SOUND_STICKER_BYTES,
    hasAudioTrack,
    webpDurationMs,
    extractStickerAudio,
    sendSoundSticker,
    tmpName,
    // للاختبار
    _internals: { varint, lengthField, createStreamingSidecar }
}
