const $ = id => document.getElementById(id)
const video = $('inputVideo'), statusBox = $('status'), user = $('inputtextUser'),
      key = $('inputtext'), limit = $('limit'), toggle = $('toggle')

const SAMPLES = 5        // 取最近 5 次的中位數
const SEND_MS = 2500     // 免費 AIO 每分鐘約 30 筆
let ages = [], guarding = false, inDanger = false
let lastSeen = 0, lastSend = 0, lastSpeak = 0, lastLog = 0, count = 0

// 在本機瀏覽器記住帳號、金鑰、門檻
function load(k){ try { return localStorage.getItem(k) } catch { return null } }
function save(k, v){ try { localStorage.setItem(k, v) } catch {} }
for (const el of [user, key, limit]) {
  el.value = load(el.id) || el.value
  el.addEventListener('input', () => { save(el.id, el.value); $('limitText').textContent = limit.value })
}
$('limitText').textContent = limit.value

function show(text, cls){ statusBox.textContent = text; statusBox.className = cls || '' }

function speak(text){
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-TW'
  speechSynthesis.speak(u)
}

toggle.onclick = () => {
  guarding = !guarding
  inDanger = false
  ages = []
  toggle.textContent = guarding ? '暫停警戒' : '開始警戒'
  show(guarding ? '警戒中' : '已暫停')
  if (guarding) speak('開始警戒')   // 手機需先由按鈕啟用語音
}

async function start(){
  try {
    await faceapi.nets.tinyFaceDetector.loadFromUri('./models')
    await faceapi.nets.ageGenderNet.loadFromUri('./models')
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: true })
    await video.play()
  } catch (e) {
    show('無法啟動，請確認相機權限與 models 資料夾')
    return console.error(e)
  }
  const canvas = faceapi.createCanvasFromMedia(video)
  $('view').append(canvas)
  toggle.disabled = false
  show('按「開始警戒」')
  detect(canvas)
}

async function detect(canvas){
  try {
    const found = await faceapi
      .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions()).withAgeAndGender()
    const size = { width: video.offsetWidth, height: video.offsetHeight }
    faceapi.matchDimensions(canvas, size)
    const faces = faceapi.resizeResults(found, size)
    faceapi.draw.drawDetections(canvas, faces)
    faces.forEach(f => new faceapi.draw.DrawTextField(
      [`約 ${Math.round(f.age)} 歲`], f.detection.box.topRight).draw(canvas))
    if (guarding) judge(faces)
  } catch (e) { console.error(e) }
  setTimeout(() => detect(canvas), 150)
}

function judge(faces){
  const now = Date.now()
  if (!faces.length) {
    if (now - lastSeen > 1500) { ages = []; inDanger = false; show('警戒中，沒有人') }
    return
  }
  lastSeen = now
  // 畫面中有多人時，以年紀最小的為準
  ages.push(Math.min(...faces.map(f => f.age)))
  if (ages.length > SAMPLES) ages.shift()
  if (ages.length < SAMPLES) return show('判斷中…')

  const age = Math.round([...ages].sort((a, b) => a - b)[Math.floor(SAMPLES / 2)])
  const child = age < Number(limit.value)
  show(child ? `小朋友請離開（約 ${age} 歲）` : `安全（約 ${age} 歲）`, child ? 'danger' : 'safe')

  if (child && now - lastSpeak > 5000) { speak('小朋友，這裡很危險喔，請離開'); lastSpeak = now }
  if (child && !inDanger && now - lastLog > 10000) { record(age); lastLog = now }
  inDanger = child
  if (now - lastSend >= SEND_MS) { lastSend = now; upload(age) }
}

async function upload(age){
  if (!user.value || !key.value) return $('upload').textContent = '未填帳號或金鑰，沒有上傳'
  try {
    const url = `https://io.adafruit.com/api/v2/${encodeURIComponent(user.value.trim())}/feeds/age/data?X-AIO-Key=${encodeURIComponent(key.value.trim())}`
    const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ value: age }) })
    $('upload').textContent = res.ok ? `已上傳：${age} 歲` : `上傳失敗（${res.status}），請檢查帳號、金鑰、feed`
  } catch { $('upload').textContent = '上傳失敗，請檢查網路' }
}

function record(age){
  const shot = document.createElement('canvas')
  shot.width = 144
  shot.height = 144 * video.videoHeight / video.videoWidth
  shot.getContext('2d').drawImage(video, 0, 0, shot.width, shot.height)
  const li = document.createElement('li'), img = new Image()
  img.src = shot.toDataURL('image/jpeg')
  img.alt = '警報截圖'
  li.append(img, `${new Date().toLocaleTimeString('zh-TW')}　約 ${age} 歲`)
  $('log').prepend(li)
  $('count').textContent = ++count
}

start()
