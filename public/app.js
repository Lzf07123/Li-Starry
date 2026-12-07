import { count, formatLetterNumber, labels, limits, normalize, sendRetryWindow, storyPrompt, storyPrompts, validateLetter } from './letter.js'
import { defaultScene, makeForestBackdrop, makeStage, stars } from './scene.js'
import { createActivityPoster, createPhoto, createStoryPhoto, sentences } from './photo.js'
import { receiptQr } from './qr.js'

const $ = (selector, root = document) => root.querySelector(selector)
const panel = $('#panel')
const layout = $('#main')
const visual = $('#visual')
const bar = $('#scene-bar')
const dialog = $('#overlay')
const dialogBody = $('#dialog-body')
const icons = {
  next: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  star: '<path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z"/>',
  down: '<path d="M12 4v15m-6-6 6 6 6-6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 7 6a1.5 1.5 0 0 0 2 0l7-6"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M6 11H4v9h16v-9h-2"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
}
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
$('.home .intro').textContent = '先想起一个人，再想起你们之间的一件小事。把它写进一颗星，把链接发给对方，等朋友亲手点亮拆信。'
$('.home .primary').outerHTML = `<div class="lead-actions">
  <a class="button primary" href="/write">写一封星星来信${icon('next')}</a>
  <a class="home-guide-link" href="#how-to-play">看例子和玩法${icon('down')}</a>
</div>`
const homeMarkup = panel.innerHTML
const hero = document.createElement('div')
hero.className = 'home-hero'
const homeGuide = createHomeGuide()
const originalBar = bar.innerHTML
document.body.prepend(makeForestBackdrop())
const stage = makeStage($('#scene'))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const accessRoute = /^\/(l|m)\/([A-Za-z0-9_-]{22})$/
const accessKey = /^[A-Za-z0-9_-]{43}$/
const storageKey = 'starry-christmas.saved.v1'
const trafficKey = 'starry-christmas.traffic.v1'
const draftKey = 'starry-christmas.draft.v1'
const receiptKey = 'starry-christmas.receipt.v1'
const unavailable = '这封信暂时无法打开'
const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const activityInvite = '今年圣诞，把祝福挂在一颗星上。写一封星星来信，等朋友亲手点亮，再留一张专属拍立得。'
const letterInvite = '我把一封圣诞来信挂在树上了。打开链接，点亮属于你的那颗星。'
const storyTitleLimit = 24
const lightTransitions = {
  waiting: { activate: 'lighting' },
  lighting: { complete: 'lit', interrupted: 'retryable', invalid: 'unavailable' },
  retryable: { activate: 'lighting' },
}
let sequence = 0
let photoObjectUrl
let posterObjectUrl
let draft
let attempt
let draftScene
let draftSource
let storedDraft
let lastTrafficPath

function randomHex(length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), n => n.toString(16).padStart(2, '0')).join('')
}

function recordNavigation(path) {
  if (path === lastTrafficPath) return
  lastTrafficPath = path
  const pages = { '/': 'home', '/write': 'write', '/sent': 'archive' }
  const page = pages[path] || ({ l: 'receive', m: 'manage' })[path.split('/')[1]]
  if (!page) return
  let visitor = null
  try {
    visitor = localStorage.getItem(trafficKey)
    if (!/^[a-f0-9]{32}$/.test(visitor || '')) {
      visitor = randomHex(16)
      localStorage.setItem(trafficKey, visitor)
    }
  } catch {
    visitor = null
  }
  fetch('/api/traffic', {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page, visitor }),
  }).catch(() => {
    // Analytics is independent of the letter flow.
  })
}

function speak(message) {
  $('#announce').replaceChildren(message)
}

function focusHeading(preventScroll = true) {
  const heading = $('h1', panel)
  if (!heading) return
  heading.tabIndex = -1
  heading.focus({ preventScroll })
}

function heading(title, kicker, intro = '') {
  return `<header class="page-heading"><p class="eyebrow"><span aria-hidden="true"></span>${kicker}</p><h1>${title}</h1>
    ${intro ? `<p class="intro">${intro}</p>` : ''}</header>`
}

function storyWritePath(prompt) {
  return `/write?prompt=${prompt.id}`
}

function writeSteps(current) {
  return `<ol class="write-steps" aria-label="寄信进度">${['选星', '写信', '预览寄出'].map((label, index) => {
    const state = index === current ? ' aria-current="step"' : index < current ? ' class="complete"' : ''
    return `<li${state}><span class="step-point" aria-hidden="true">${index < current ? icon('check') : index + 1}</span>${label}</li>`
  }).join('')}</ol>`
}

function createHomeGuide() {
  const example = storyPrompts[0]
  const section = document.createElement('section')
  section.className = 'home-guide'
  section.setAttribute('aria-labelledby', 'how-to-play')
  section.innerHTML = `<div class="guide-inner">
    <h2 id="how-to-play" tabindex="-1">星星来信怎么玩</h2>
    <ol class="guide-steps">
      <li><span class="guide-icon">${icon('star')}</span><h3>选星写信</h3><p>点树上的星或从列表挑一颗。选题有写作示例，也可以自由写。</p></li>
      <li><span class="guide-icon">${icon('letter')}</span><h3>把信发出去</h3><p>预览后生成收信链接，复制到聊天里发给朋友。把管理链接留给自己。</p></li>
      <li><span class="guide-icon">${icon('camera')}</span><h3>点亮、留影、回信</h3><p>朋友点亮星星后，可以拍照留念、给你写回信，或从主题拍立得把题目传给下一个人。</p></li>
    </ol>
    <div class="guide-invite">
      <div><h3>今年，有人记得你</h3><p>${example.question}</p>
        <blockquote class="guide-example">「${example.example}」</blockquote></div>
      <div class="actions">
        <a class="button primary" href="${storyWritePath(example)}">用这道题写信${icon('next')}</a>
        <button class="button secondary" id="share-activity" type="button">${icon('share')}分享活动</button>
      </div>
    </div>
  </div>`
  $('#share-activity', section).addEventListener('click', showActivityInvite)
  return section
}

function view(name, markup, withScene = false) {
  if (dialog.open) dialog.close()
  if (photoObjectUrl) {
    URL.revokeObjectURL(photoObjectUrl)
    photoObjectUrl = undefined
  }
  if (name !== 'home' && hero.isConnected) {
    layout.prepend(panel, visual)
    hero.remove()
    homeGuide.remove()
  }
  layout.className = `layout ${withScene ? name : `single ${name}`}`
  panel.innerHTML = markup
  visual.hidden = !withScene
  if (!withScene) stage.hide()
  bar.innerHTML = originalBar
  visual.setAttribute('aria-label', name === 'photo' ? '拍立得取景框' : '粒子圣诞树')
  const archive = $('.archive-link')
  if (name === 'archive') archive.setAttribute('aria-current', 'page')
  else archive.removeAttribute('aria-current')
  focusHeading()
  window.scrollTo(0, 0)
}

function navigate(path, state) {
  history.pushState(null, '', path)
  openRoute(state)
}

async function api(path, { method = 'GET', token, key, input } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (key) headers['Idempotency-Key'] = key
  if (input) headers['Content-Type'] = 'application/json'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    let response
    let payload
    try {
      response = await fetch(path, {
        method, headers, signal: controller.signal, redirect: 'error', cache: 'no-store',
        body: input ? JSON.stringify(input) : undefined,
      })
      if (response.status === 204) return
      payload = await response.json()
    } catch {
      throw new Error('连接中断或超时，请重试')
    }
    if (!response.ok) throw Object.assign(new Error(payload.message), { status: response.status, ...payload })
    return payload
  } finally {
    clearTimeout(timer)
  }
}

function releasePoster() {
  if (!posterObjectUrl) return
  URL.revokeObjectURL(posterObjectUrl)
  posterObjectUrl = undefined
}

function openDialog(title, content, build) {
  releasePoster()
  dialogBody.innerHTML = `<h2 id="dialog-title"></h2>${content}`
  $('#dialog-title', dialogBody).textContent = title
  build?.()
  dialog.showModal()
}

function absolute(path) {
  return new URL(path, location.origin).href
}

async function copyText(value, title, feedback = $('#link-feedback')) {
  const current = sequence
  try {
    await navigator.clipboard.writeText(value)
    speak(`${title}已复制`)
    if (feedback?.isConnected) feedback.textContent = `${title}已复制`
  } catch {
    if (current !== sequence) return
    openDialog(title, '<p>选中下方内容后复制。</p><textarea aria-label="复制内容" rows="4" readonly></textarea>')
    const text = $('textarea', dialogBody)
    text.value = value
    text.focus()
    text.select()
  }
}

function copyLink(path, title) {
  return copyText(absolute(path), title)
}

function showActivityInvite() {
  const url = absolute('/')
  const message = `${activityInvite}\n${url}`
  openDialog('分享圣诞邮局', `<p class="invite-message"></p>
    <p class="hint">复制邀请发到聊天里，或生成带活动二维码的海报。朋友打开的是写信活动首页。</p>
    ${localPreview ? '<p class="hint">这是本机预览。要发给朋友，请从对外开放的站点生成邀请或海报。</p>' : ''}
    <div class="actions">
      <button class="button primary" id="copy-invite" type="button">${icon('copy')}复制活动邀请</button>
      <button class="button secondary" id="make-poster" type="button">生成活动海报</button>
    </div>
    <p class="notice" id="invite-feedback" role="status"></p>
    <p class="error" id="poster-error" role="alert"></p>
    <figure class="invite-poster" hidden>
      <img width="1080" height="1440" alt="圣诞邮局活动海报，右下方附首页二维码">
      <figcaption><a class="button secondary" download="星星来信活动海报.png">${icon('download')}保存海报</a><span>也可以长按图片保存</span></figcaption>
    </figure>`)
  $('.invite-message', dialogBody).textContent = activityInvite
  const feedback = $('#invite-feedback', dialogBody)
  const generate = $('#make-poster', dialogBody)
  const poster = $('.invite-poster', dialogBody)
  const error = $('#poster-error', dialogBody)
  $('#copy-invite', dialogBody).addEventListener('click', () => copyText(message, '活动邀请', feedback))
  generate.addEventListener('click', async () => {
    generate.disabled = true
    generate.textContent = '正在生成…'
    error.textContent = ''
    try {
      const image = await createActivityPoster(url)
      if (!dialog.open || !generate.isConnected) return
      posterObjectUrl = URL.createObjectURL(image)
      $('img', poster).src = posterObjectUrl
      const save = $('a', poster)
      save.href = posterObjectUrl
      poster.hidden = false
      generate.hidden = true
      feedback.textContent = '海报已生成'
      save.focus({ preventScroll: true })
      poster.scrollIntoView({ block: 'nearest' })
    } catch {
      if (!generate.isConnected) return
      generate.disabled = false
      generate.textContent = '重试生成海报'
      error.textContent = '海报暂时无法生成，你仍然可以复制活动邀请。'
    }
  })
}

function showQr(path) {
  openDialog('用手机打开收信链接', `<p>用手机相机或微信扫一扫，打开这封信，再点亮星星拆开。</p>
    ${localPreview ? '<p class="hint">二维码指向当前电脑的本机地址。手机扫码请使用对外开放的站点。</p>' : ''}
    <canvas role="img" aria-label="收信链接二维码"></canvas><p class="error" role="alert"></p>
    <a class="button secondary" target="_blank" rel="noopener noreferrer">在此设备打开收信页</a>`,
    () => {
      const canvas = $('canvas', dialogBody)
      $('a', dialogBody).href = path
      try { receiptQr(canvas, absolute(path)) }
      catch {
        canvas.hidden = true
        $('.error', dialogBody).textContent = '链接太长，无法生成二维码。请复制收信链接。'
      }
    })
}

function stored() {
  try {
    const records = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return records.filter(entry => /^[A-Za-z0-9_-]{22}$/.test(entry.id) && accessKey.test(entry.token))
  } catch {
    return []
  }
}

function saveLocal(records) {
  try {
    if (records.length) localStorage.setItem(storageKey, JSON.stringify(records))
    else localStorage.removeItem(storageKey)
    return true
  } catch {
    return false
  }
}

function identify(path, hash = location.hash) {
  const match = accessRoute.exec(path)
  const token = new URLSearchParams(hash.slice(1)).get('k')
  return match && token && accessKey.test(token) ? { kind: match[1], id: match[2], token } : null
}

function remember(input, path) {
  const url = new URL(path, location.origin)
  const { id, token } = identify(url.pathname, url.hash)
  input.checked = stored().some(entry => entry.id === id && entry.token === token)
  input.addEventListener('change', () => {
    const records = stored().filter(entry => entry.id !== id)
    if (input.checked) records.unshift({ id, token })
    if (!saveLocal(records)) {
      input.checked = !input.checked
      $('#link-feedback').textContent = '浏览器无法保存本机记录，请保留管理链接。'
    } else $('#link-feedback').textContent = input.checked ? '已在此设备记住' : '已移除本机入口'
  })
}

function renderHome(initial) {
  const inGuide = location.hash === '#how-to-play'
  if (hero.isConnected) {
    if (inGuide) $('#how-to-play').scrollIntoView()
    else window.scrollTo(0, 0)
    return
  }
  if (!initial) view('home', homeMarkup, true)
  hero.append(panel, visual)
  layout.append(hero, homeGuide)
  if (inGuide) $('#how-to-play').scrollIntoView()
  bar.innerHTML = `<p class="tree-hint" role="status">拖动树身。点树顶亮灯，点枝上的小星找题。</p>
    <div class="home-tree-actions" role="group" aria-label="圣诞树互动">
      <button id="tree-lights" class="quiet" type="button" aria-pressed="false">彩灯</button>
      <button id="tree-snow" class="quiet" type="button">落一场雪</button>
      <button id="pause" class="quiet" type="button" aria-pressed="false" hidden>暂停转动</button>
    </div>`
  const pause = $('#pause', bar)
  const lights = $('#tree-lights', bar)
  const feedback = $('.tree-hint', bar)
  function toggleLights() {
    const lit = stage.toggleLights()
    lights.setAttribute('aria-pressed', String(lit))
    feedback.textContent = lit ? '彩灯亮起来了。' : '树灯恢复到柔和亮度。'
  }
  const explore = new Map([0, 4, 11].map((id, index) => {
    const prompt = storyPrompts[index]
    return [id, {
      label: `看写信题「${prompt.title}」`,
      open: () => openDialog(prompt.title, `<p>${prompt.question}</p>
        <blockquote class="quote-preview">「${prompt.example}」</blockquote>
        <div class="actions"><a class="button primary" href="${storyWritePath(prompt)}">用这道题写信${icon('next')}</a></div>`),
    }]
  }))
  stage.show(defaultScene, { auto: true, rotate: true, assemble: true, explore, light: toggleLights })
  lights.addEventListener('click', toggleLights)
  $('#tree-snow', bar).addEventListener('click', () => {
    stage.snowfall()
    feedback.textContent = reduced.matches ? '雪花落在树旁。' : '雪花落下来了。'
  })
  function sync() { pause.hidden = reduced.matches }
  sync()
  reduced.onchange = sync
  pause.addEventListener('click', () => {
    const paused = stage.pause()
    pause.textContent = paused ? '继续转动' : '暂停转动'
    pause.setAttribute('aria-pressed', paused)
  })
  const count = $('#light-count')
  api('/api/stars/stats').then(({ visitors }) => {
    if (!count?.isConnected || !Number.isSafeInteger(visitors) || visitors < 0) return
    const number = document.createElement('strong')
    number.textContent = visitors.toLocaleString('zh-CN')
    count.insertAdjacentHTML('afterbegin', icon('star'))
    count.append('已有 ', number, ' 位访客点亮星星')
  }).catch(() => {
    // The optional count can be unavailable while writing and reading still work.
  })
}

function fields() {
  const field = (name, type) => {
    const control = type === 'textarea'
      ? `<textarea name="${name}" id="${name}" rows="5" required></textarea>`
      : `<input name="${name}" id="${name}" type="text" autocomplete="off" required>`
    return `<div class="field">
      <div class="field-top"><label for="${name}">${labels[name]}</label><span class="meta" id="${name}-count"></span></div>
      ${control}
      <p class="error" id="${name}-error"></p>
    </div>`
  }
  return `<div class="fields">
    <div class="name-fields">${field('to', 'text')}${field('from', 'text')}</div>
    ${field('message', 'textarea')}
  </div>`
}

function setupFields(form, value) {
  for (const name of Object.keys(labels)) {
    const input = form.elements[name]
    const counter = $(`#${name}-count`, form)
    input.value = value?.[name] || ''
    input.setAttribute('aria-describedby', `${name}-count ${name}-error`)
    const showCount = () => {
      const n = count(normalize(input.value, name))
      counter.textContent = `${n} / ${limits[name]}`
      counter.classList.toggle('accent', n > limits[name])
    }
    input.addEventListener('input', () => {
      showCount()
      if (!input.hasAttribute('aria-invalid')) return
      const { errors } = validateLetter({ [name]: input.value }, false)
      $(`#${name}-error`, form).textContent = errors[name] || ''
      if (!errors[name]) input.removeAttribute('aria-invalid')
    })
    showCount()
  }
}

function showErrors(form, errors = {}) {
  let first
  for (const name of Object.keys(labels)) {
    const input = form.elements[name]
    if (!input) continue
    const error = errors[name]
    $(`#${name}-error`, form).textContent = error || ''
    if (error) {
      input.setAttribute('aria-invalid', 'true')
      first ||= input
    } else input.removeAttribute('aria-invalid')
  }
  first?.focus()
}

function formValue(form) {
  const { value, errors } = validateLetter(Object.fromEntries(new FormData(form)), false)
  showErrors(form, errors)
  return Object.keys(errors).length ? null : value
}

function readDraft() {
  storedDraft = null
  try {
    storedDraft = localStorage.getItem(draftKey)
    const saved = JSON.parse(storedDraft)
    if (!saved || !Number.isInteger(saved.scene?.seed) || saved.scene.seed < 0 || saved.scene.seed > 0xffffffff ||
        ![1, 2].includes(saved.scene.version) || !['star', 'note', 'preview'].includes(saved.step) ||
        !saved.draft || Object.keys(labels).some(name => typeof (saved.draft[name] ?? '') !== 'string')) return null
    const { star, prompt } = saved.draft
    if (star != null && (!Number.isInteger(star) || !stars[star])) return null
    if (star == null && saved.step !== 'star') return null
    if (prompt && !storyPrompt(prompt)) return null
    if (saved.step === 'preview' && Object.keys(validateLetter(saved.draft, false).errors).length) return null
    if (saved.attempt && (!/^[a-f0-9]{48}$/.test(saved.attempt.key) ||
        typeof saved.attempt.payload !== 'string' ||
        (saved.attempt.started !== null && !Number.isSafeInteger(saved.attempt.started)))) saved.attempt = null
    return saved
  } catch {
    return null
  }
}

function persistDraft(step) {
  const status = $('#draft-status')
  try {
    if (localStorage.getItem(draftKey) !== storedDraft) {
      status.textContent = '另一页面已更新草稿。请打开写信页查看最新草稿。'
      return false
    }
    const next = JSON.stringify({ draft, scene: draftScene, source: draftSource, step, attempt })
    localStorage.setItem(draftKey, next)
    storedDraft = next
    if (status.textContent !== '草稿已保存在此浏览器。') status.textContent = '草稿已保存在此浏览器。'
  } catch {
    status.textContent = '浏览器无法保存草稿，请保留此页面。'
  }
  return true
}

function clearDraft() {
  if (storedDraft === null) return true
  try {
    if (localStorage.getItem(draftKey) !== storedDraft) return false
    localStorage.removeItem(draftKey)
    storedDraft = null
    return true
  } catch {
    return false
  }
}

function confirmDiscard(next, pending = Number.isSafeInteger(attempt?.started)) {
  openDialog('清除这份草稿？', `<p>${pending
    ? '上次寄信的结果尚未确认。清除草稿后，将无法继续找回那次生成的链接。'
    : '草稿中的文字和选星会一并清除。'}</p>
    <div class="actions"><button class="button secondary" id="discard-draft" type="button">清除草稿</button></div>
    <p class="error" role="alert"></p>`)
  $('#discard-draft', dialogBody).addEventListener('click', () => {
    if (clearDraft()) next()
    else $('.error', dialogBody).textContent = '无法清除草稿。请重新打开写信页后再试。'
  })
}

function draftActions() {
  return `<p class="hint" id="draft-status" role="status">编辑内容会保存在此浏览器。</p>
    <button class="quiet" id="clear-draft" type="button">清除草稿</button>`
}

function setupDraftActions() {
  $('#clear-draft').addEventListener('click', () => confirmDiscard(() => openRoute()))
}

function startDraft(reply, prompt) {
  draft = { ...reply, prompt: prompt?.id }
  draftSource = prompt?.id
  attempt = null
  draftScene = { ...defaultScene, seed: crypto.getRandomValues(new Uint32Array(1))[0] }
  renderWrite()
}

function resumeDraft(saved) {
  draft = saved.draft
  draftSource = saved.source
  draftScene = saved.scene
  attempt = saved.attempt
  if (saved.step === 'preview') renderPreview()
  else if (saved.step === 'note') renderNote()
  else renderWrite()
}

function receiptId(result) {
  const manage = /^\/m\/([A-Za-z0-9_-]{22})#k=[A-Za-z0-9_-]{43}$/.exec(result?.manageLink)
  const read = /^\/l\/([A-Za-z0-9_-]{22})#k=[A-Za-z0-9_-]{43}$/.exec(result?.readLink)
  return manage && read?.[1] === manage[1] ? manage[1] : null
}

function saveReceipt(result, prompt) {
  try {
    const id = receiptId(result)
    if (!id) return
    sessionStorage.setItem(receiptKey, JSON.stringify({ result, prompt }))
    history.replaceState({ receipt: id }, '')
  } catch {
    // Links remain available on the delivery screen if session storage is unavailable.
  }
}

function readReceipt() {
  try {
    const id = history.state?.receipt
    if (!id) return null
    const saved = JSON.parse(sessionStorage.getItem(receiptKey))
    return receiptId(saved?.result) === id ? saved : null
  } catch {
    return null
  }
}

function letterMarkup() {
  return `<article class="letter" aria-label="信笺">
    <div class="postmark" aria-hidden="true">${icon('star')}</div>
    <h2 class="letter-to"></h2>
    <p class="letter-body"></p>
    <p class="letter-sign"></p>
    <footer class="letter-footer">
      <span class="letter-number"></span>
      <p class="letter-date"></p>
    </footer>
  </article>`
}

function fillLetter(letter, root = panel) {
  $('.letter-to', root).textContent = `给 ${letter.to}`
  $('.letter-body', root).textContent = letter.message
  $('.letter-sign', root).textContent = letter.from
  $('.letter-number', root).textContent = formatLetterNumber(letter.number)
  $('.letter-date', root).textContent = letter.sentDay || ''
}

function renderWrite() {
  const prompt = storyPrompt(draft.prompt)
  const options = ['树冠', '树腰', '下枝'].map(zone => `<fieldset class="star-row"><legend>${zone}</legend><div class="star-options">
    ${stars.map(({ name }, id) => {
      const [position, label] = name.split(' · ')
      if (position !== zone) return ''
      return `<label class="star-option"><input class="sr-only" type="radio" name="star" value="${id}" aria-label="${zone} · ${label}" aria-describedby="star-error"><span>${icon('star')}${label}</span></label>`
    }).join('')}</div></fieldset>`).join('')
  view('write', `<header class="page-heading">
      ${writeSteps(0)}<h1>挑一颗星</h1>
      <p class="intro">点树上的星，或从列表选一颗。朋友会亲手点亮这颗星来拆信。</p>
      <p class="hint">${prompt
        ? `已带入题目「${prompt.title}」。选好星后，可以照这道题写，也可以换题。`
        : '下一步有「今年，有人记得你」的三道题和写作示例，也可以直接写自己的祝福。'}</p>
    </header>
    <form class="form-card star-picker" id="choose-star" novalidate aria-label="选择星位">
      ${options}
      <p class="error" id="star-error" role="alert"></p>
      <div class="actions"><button class="button primary" type="submit">开始写信${icon('next')}</button></div>
      ${draftActions()}
    </form>`, true)
  setupDraftActions()
  const form = $('#choose-star')
  const radios = Array.from(form.elements.star)
  const error = $('#star-error')
  if (draft.star != null) radios[draft.star].checked = true
  stage.show({ ...draftScene, star: draft.star ?? null }, { pick(id) {
    radios[id].checked = true
    selectStar(id)
    speak(`已选择${stars[id].name}`)
  } })
  function selectStar(id) {
    draft.star = id
    error.textContent = ''
    radios.forEach(input => input.removeAttribute('aria-invalid'))
    stage.choose(id)
    bar.firstElementChild.textContent = `已选 ${stars[id].name}`
    persistDraft('star')
  }
  bar.firstElementChild.textContent = draft.star == null ? '树上有 12 个星位' : `已选 ${stars[draft.star].name}`
  form.addEventListener('change', event => selectStar(Number(event.target.value)))
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (draft.star == null) {
      error.textContent = '先选一颗星，再开始写信。'
      radios.forEach(input => input.setAttribute('aria-invalid', 'true'))
      radios[0].focus()
      return
    }
    renderNote()
    persistDraft('note')
  })
}

function renderNote() {
  view('write-note', `<header class="page-heading">${writeSteps(1)}<h1>写下你记得的事</h1>
      <p class="intro">从一个画面写起。那天在哪里，对方做了什么，你为什么记到现在？</p>
    </header>
    <form class="letter compose-paper" id="compose" novalidate>
      <p class="star-tag">${icon('star')}<span>${stars[draft.star].name}</span></p>
      <fieldset class="story-prompts" aria-describedby="story-help">
        <legend>今年，有人记得你</legend>
        <p class="story-help" id="story-help">选一道让你想起朋友的题。对方拆信后，可以做一张拍立得，把同一道题传给别人。</p>
        ${storyPrompts.map(({ id, question }) => `<label><input class="sr-only" type="radio" name="prompt" value="${id}"><span>${question}</span></label>`).join('')}
        <label><input class="sr-only" type="radio" name="prompt" value="" checked><span>按自己的话写</span></label>
        <p class="story-example" id="story-example" role="status"></p>
      </fieldset>
      ${fields()}
      <details class="writing-prompts">
        <summary>想借一句开头？</summary>
        <div class="prompt-options" role="group" aria-label="选一句开头">
          <button type="button">这个冬天，我最想和你说一声谢谢。</button>
          <button type="button">今天有件小事，让我想起了你。</button>
          <button type="button">今年圣诞，要把一份祝福送给你。</button>
        </div>
      </details>
      <div class="actions">
        <button class="paper-link" id="back-to-star" type="button">${icon('back')}返回选星</button>
        <button class="button primary" type="submit">预览来信${icon('next')}</button>
      </div>
      ${draftActions()}
    </form>`)
  setupDraftActions()
  const form = $('#compose')
  setupFields(form, draft)
  form.elements.prompt.value = draft.prompt || ''
  const message = form.elements.message
  const example = $('#story-example', form)
  const prompts = $('.writing-prompts', form)
  message.setAttribute('aria-describedby', `story-example ${message.getAttribute('aria-describedby')}`)
  function updatePrompts() { prompts.hidden = Boolean(form.elements.prompt.value || message.value.trim()) }
  function updateExample() {
    const selected = storyPrompt(form.elements.prompt.value)
    example.textContent = selected
      ? `写法示例「${selected.example}」`
      : '自由写也可以从一件小事开始。比如「那天我们一起……，我一直记得。」'
    updatePrompts()
  }
  updateExample()
  function saveFields() {
    Object.assign(draft, Object.fromEntries(new FormData(form)))
    persistDraft('note')
  }
  $('.story-prompts', form).addEventListener('change', () => {
    updateExample()
    saveFields()
  })
  form.addEventListener('input', event => {
    if (Object.hasOwn(labels, event.target.name)) saveFields()
  })
  message.addEventListener('input', updatePrompts)
  for (const choice of prompts.querySelectorAll('button')) {
    choice.addEventListener('click', () => {
      if (message.value.trim()) return
      message.value = `${choice.textContent}\n`
      prompts.open = false
      message.dispatchEvent(new Event('input', { bubbles: true }))
      message.focus()
      message.setSelectionRange(message.value.length, message.value.length)
    })
  }
  $('#back-to-star').addEventListener('click', () => {
    Object.assign(draft, Object.fromEntries(new FormData(form)))
    renderWrite()
    persistDraft('star')
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    const result = formValue(form)
    if (!result) return
    Object.assign(draft, result, { prompt: form.elements.prompt.value })
    renderPreview()
    persistDraft('preview')
  })
}

function renderPreview() {
  view('preview', `<header class="page-heading">${writeSteps(2)}<h1>看看朋友会收到什么</h1>
      <p class="intro">核对称呼、落款和正文。生成链接后，你可以选择怎么发给朋友。</p>
    </header>
    ${letterMarkup()}
    <div class="action-dock">
      <p class="hint">收到链接的人都可以阅读。信件会保留 90 天，也可以提前撤回。</p>
      <p class="error" id="send-error" role="alert"></p>
      <div class="actions">
        <button class="quiet" id="back" type="button">${icon('back')}返回修改</button>
        <button class="button primary" id="send" type="button">生成收信链接${icon('next')}</button>
      </div>
      ${draftActions()}
    </div>`, true)
  setupDraftActions()
  fillLetter(draft)
  bar.firstElementChild.textContent = `信件挂在 ${stars[draft.star].name}`
  stage.show({ ...draftScene, star: draft.star })
  $('#back').addEventListener('click', () => {
    renderNote()
    persistDraft('note')
  })
  const send = $('#send')
  const back = $('#back')
  const discard = $('#clear-draft')
  const sendError = $('#send-error')
  const input = { to: draft.to, from: draft.from, message: draft.message, star: draft.star,
    prompt: draft.prompt || undefined, seed: draftScene.seed, sceneVersion: draftScene.version }
  const payload = JSON.stringify(input)
  const newAttempt = () => ({ payload, key: randomHex(24), started: null })
  if (attempt?.payload !== payload) attempt = newAttempt()
  const expired = () => attempt.started !== null && Date.now() - attempt.started >= sendRetryWindow
  let shownExpiry = false
  function showExpiry() {
    shownExpiry = true
    sendError.textContent = '上次寄信已超过恢复时间，再次生成链接可能寄出一封新信。'
    send.textContent = '重新生成链接'
  }
  if (expired()) showExpiry()
  else if (attempt.started !== null) send.textContent = '继续生成链接'
  send.addEventListener('click', async () => {
    if (expired() && !shownExpiry) {
      showExpiry()
      return
    }
    const current = sequence
    if (expired()) attempt = newAttempt()
    attempt.started ??= Date.now()
    if (!persistDraft('preview')) return
    send.disabled = back.disabled = discard.disabled = true
    send.textContent = '正在生成链接…'
    sendError.textContent = ''
    try {
      const result = await api('/api/letters', { method: 'POST', key: attempt.key, input })
      if (current === sequence) {
        saveReceipt(result, input.prompt)
        clearDraft()
        renderDelivered(result, input.prompt)
      }
    } catch (error) {
      if (current !== sequence) return
      if (error.code === 'retry_conflict' || error.code === 'unavailable') {
        attempt = newAttempt()
        persistDraft('preview')
      }
      shownExpiry = false
      sendError.textContent = error.message
      send.disabled = back.disabled = discard.disabled = false
      send.textContent = '重试生成链接'
    }
  })
}

function renderDelivered(result, prompt) {
  view('delivered', `<header class="page-heading outcome">
      <span class="outcome-seal" aria-hidden="true">${icon('check')}</span>
      <h1>收信链接已生成</h1>
      <p class="letter-number">${formatLetterNumber(result.number)}</p>
      <p class="intro" id="expiry"></p>
    </header>
    <div class="link-grid">
      <section class="box delivery-share">
        <h2>把来信发给朋友</h2>
        <p class="hint">复制送信文案，再贴到和朋友的聊天里。也可以只发收信链接，当面时可请对方扫二维码。</p>
        <div class="actions">
          <button id="copy-letter-invite" class="button primary" type="button">${icon('copy')}复制送信文案</button>
          <button id="share" class="button secondary" type="button" hidden>分享来信</button>
          <button id="copy-read" class="button secondary" type="button">复制收信链接</button>
          <button id="qr" class="button secondary" type="button">收信二维码</button>
        </div>
      </section>
      <section class="box">
        <h2>管理链接</h2>
        <p class="hint">把管理链接留给自己，换设备时也能凭它修改或撤回这封信。</p>
        <div class="actions">
          <button id="copy-manage" class="button secondary" type="button">${icon('copy')}复制管理链接</button>
          <a id="manage" class="quiet" href="/">管理这封信</a>
        </div>
        <label class="check"><input id="remember" type="checkbox" aria-describedby="remember-hint">在此设备记住</label>
        <p class="hint" id="remember-hint">勾选后，可以从页顶的「我写过的信」回到这里管理。</p>
      </section>
    </div>
    <p class="notice" id="link-feedback" role="status"></p>`)
  $('#expiry').textContent = `这封信将保留至 ${result.expiresDay}（北京时间）。`
  $('#copy-read').addEventListener('click', () => copyLink(result.readLink, '收信链接'))
  const url = absolute(result.readLink)
  const invitationText = prompt
    ? '有件小事，我一直记得。我把它写进了一颗星里，等你来拆。'
    : letterInvite
  const invitation = `${invitationText}\n${url}`
  $('#copy-letter-invite').addEventListener('click', () => copyText(invitation, '送信文案'))
  const share = $('#share')
  share.hidden = typeof navigator.share !== 'function'
  share.addEventListener('click', async () => {
    try { await navigator.share({ title: '星星来信', text: invitationText, url }) }
    catch (error) {
      if (error.name !== 'AbortError' && share.isConnected) copyText(invitation, '送信文案')
    }
  })
  $('#qr').addEventListener('click', () => showQr(result.readLink))
  $('#copy-manage').addEventListener('click', () => copyLink(result.manageLink, '管理链接'))
  $('#manage').href = result.manageLink
  remember($('#remember'), result.manageLink)
}

function renderClosed(letter, access) {
  let state = 'waiting'
  const current = sequence
  view('receive', `${heading('有一封星星来信', '收信')}
    <div class="envelope-card" data-lighting="waiting">
      <svg class="envelope-art" viewBox="0 0 280 170" aria-hidden="true">
        <defs>
          <linearGradient id="envelope-paper" x2=".62" y2="1"><stop stop-color="#fff2d8"/><stop offset="1" stop-color="#c7ae83"/></linearGradient>
          <linearGradient id="envelope-wax" x2=".55" y2="1"><stop stop-color="#936752"/><stop offset="1" stop-color="#553b36"/></linearGradient>
        </defs>
        <rect x="3" y="3" width="274" height="164" rx="10" class="envelope-fill"/>
        <path d="m4 157 92-73m180 73-92-73" class="envelope-fold"/>
        <path d="m8 8 116 94c10 8 22 8 32 0L272 8" class="envelope-flap"/>
        <circle cx="140" cy="102" r="20" class="envelope-seal"/>
        <circle cx="140" cy="102" r="15" class="envelope-ring"/>
        <path class="envelope-star" d="M140 91c0 7-4 11-11 11 7 0 11 4 11 11 0-7 4-11 11-11-7 0-11-4-11-11Z"/>
      </svg>
      <p class="intro" id="recipient"></p>
      <p class="hint">点亮树上闪烁的星，或按下「点亮并拆信」，信笺就会展开。想换到手机上读，可以出示收信二维码。</p>
      <p class="error" id="open-error" role="alert"></p>
      <div class="actions">
        <button id="open-letter" class="button primary" type="button">点亮并拆信${icon('next')}</button>
        <button id="read-qr" class="quiet" type="button">用手机拆信</button>
      </div>
    </div>`, true)
  $('#recipient').textContent = `致 ${letter.to}`
  const invitation = $('.envelope-card', panel)
  const button = $('#open-letter')
  const errorBox = $('#open-error')
  function advance(event) {
    const next = lightTransitions[state]?.[event]
    if (!next) return false
    state = next
    invitation.dataset.lighting = state
    button.disabled = state === 'lighting'
    return true
  }
  async function open() {
    if (!advance('activate')) return
    button.textContent = '正在点亮…'
    errorBox.textContent = ''
    speak('正在点亮星星')
    try {
      const latest = await api(`/api/letters/${access.id}/light`, { method: 'POST', token: access.token })
      if (current !== sequence) return
      advance('complete')
      speak('星星已点亮')
      renderOpen(latest, true)
    } catch (error) {
      if (current !== sequence) return
      if (error.status === 404) {
        advance('invalid')
        renderUnavailable()
        return
      }
      advance('interrupted')
      button.innerHTML = `重试点亮${icon('next')}`
      errorBox.textContent = error.message
    }
  }
  stage.show(letter.scene, { open, glow: true })
  bar.firstElementChild.textContent = '点亮树上的星，也能拆开来信'
  button.addEventListener('click', open)
  $('#read-qr').addEventListener('click', () => showQr(location.pathname + location.hash))
}

function renderOpen(letter, animate = false) {
  const prompt = storyPrompt(letter.prompt)
  view('open', `${heading('来自圣诞树的祝福', '星星来信')}
    ${letterMarkup()}
    <div class="action-dock">
      <p class="hint">${prompt
        ? '把这份心意做成可分享的拍立得。朋友扫图上的码，就能用同一道题写给另一个人。'
        : '转动圣诞树选个角度，就能拍一张带双方落款的留念照。'}</p>
      <div class="actions">
        <button id="photo" class="button primary" type="button">${icon('camera')}${prompt ? '制作分享拍立得' : '拍张圣诞拍立得'}</button>
        <button id="reply" class="quiet" type="button" aria-describedby="reply-hint">回寄一封${icon('next')}</button>
      </div>
      <p class="hint" id="reply-hint">回信会带入双方昵称。写完后，把新收信链接发给原寄信人。</p>
    </div>`, true)
  fillLetter(letter)
  $('.letter').classList.toggle('letter-reveal', animate)
  stage.show(letter.scene, { keep: animate })
  if (animate) stage.focus(letter.scene.star)
  $('#photo').addEventListener('click', () => renderCamera(letter))
  $('#reply').addEventListener('click', () => navigate('/write', { to: letter.from, from: letter.to }))
}

function renderCamera(letter, { sharing = true, quote = '', title } = {}) {
  const current = sequence
  const prompt = storyPrompt(letter.prompt)
  const activityUrl = sharing && prompt ? absolute(storyWritePath(prompt)) : null
  view('photo', `${heading(activityUrl ? '制作分享拍立得' : '圣诞拍立得', '树下留影',
    '先转动树身取景，再生成照片预览。满意后可以保存。')}
    <form class="form-card" id="camera" novalidate>
      ${activityUrl ? `<div class="field">
        <label for="story-title">分享标题</label>
        <input id="story-title" type="text" autocomplete="off" required aria-describedby="title-hint photo-error">
        <p class="hint" id="title-hint">写一句你愿意分享的话，最多 ${storyTitleLimit} 个字。照片只放标题、树景和同题二维码。想把落款印在照片上，可以改拍私人留念。</p>
      </div>` : `<div class="field"><label for="quote">祝福摘录</label>
        <select id="quote" aria-describedby="quote-hint"><option value="">只保留落款和日期</option></select>
        <p class="hint" id="quote-hint">照片会印上双方落款和日期。想留下一句来信里的话，可以从这里选。</p>
      </div>
      <blockquote id="quote-preview" class="quote-preview" hidden></blockquote>`}
      <p class="error" id="photo-error" role="alert"></p>
      <div class="actions">
        <button id="capture" class="button primary" type="submit">${icon('camera')}${activityUrl ? '生成分享拍立得' : '按下快门'}</button>
        <button id="camera-back" class="quiet" type="button">${icon('back')}回到信笺</button>
        ${prompt ? `<button id="photo-mode" class="quiet" type="button">${activityUrl ? '拍张私人留念' : '制作分享拍立得'}</button>` : ''}
      </div>
    </form>`, true)
  bar.innerHTML = `<span>拖动树身，或用按钮调整角度</span><div class="actions" role="group" aria-label="旋转圣诞树">
    <button type="button" id="turn-left" class="button secondary">${icon('back')}左转</button>
    <button type="button" id="turn-right" class="button secondary">右转${icon('next')}</button>
  </div>`
  stage.show(letter.scene, { keep: true, rotate: true, glow: letter.scene.version === 2 })
  const select = $('#quote')
  const titleInput = $('#story-title')
  const errorBox = $('#photo-error')
  const lines = select ? sentences(letter.message) : []
  if (titleInput) {
    titleInput.value = title ?? prompt.title
    titleInput.addEventListener('input', () => {
      titleInput.removeAttribute('aria-invalid')
      errorBox.textContent = ''
    })
  } else {
    for (const [index, line] of lines.entries()) {
      const chars = [...line]
      const label = chars.length > 54 ? `${chars.slice(0, 54).join('')}…` : line
      select.add(new Option(label, String(index)))
    }
    select.value = quote
    const quotePreview = $('#quote-preview')
    function updateQuote() {
      quotePreview.textContent = lines[select.value] || ''
      quotePreview.hidden = !quotePreview.textContent
    }
    select.addEventListener('change', updateQuote)
    updateQuote()
  }
  function photoOptions(sharing) {
    return { sharing, quote: select?.value ?? quote, title: titleInput?.value ?? title }
  }
  $('#turn-left').addEventListener('click', () => stage.turn(-Math.PI / 12))
  $('#turn-right').addEventListener('click', () => stage.turn(Math.PI / 12))
  $('#camera-back').addEventListener('click', () => renderOpen(letter))
  $('#photo-mode')?.addEventListener('click', () => renderCamera(letter, photoOptions(!activityUrl)))
  const capture = $('#capture')
  $('#camera').addEventListener('submit', async event => {
    event.preventDefault()
    if (capture.disabled) return
    const options = photoOptions(Boolean(activityUrl))
    const title = normalize(options.title, 'title')
    if (activityUrl && (!title || count(title) > storyTitleLimit)) {
      errorBox.textContent = title ? `分享标题最多 ${storyTitleLimit} 个字。` : '请给拍立得写一个分享标题。'
      titleInput.setAttribute('aria-invalid', 'true')
      titleInput.focus()
      return
    }
    const control = titleInput || select
    capture.disabled = control.disabled = true
    capture.textContent = '正在显影…'
    errorBox.textContent = ''
    try {
      const file = activityUrl
        ? await createStoryPhoto(stage, title, activityUrl)
        : await createPhoto(stage, letter, lines[options.quote])
      if (current === sequence && capture.isConnected) photoPreview(file, letter, options, activityUrl)
    } catch {
      if (!capture.isConnected) return
      errorBox.textContent = '照片暂时无法生成，请重试。'
      capture.disabled = control.disabled = false
      capture.innerHTML = `${icon('camera')}重试拍摄`
    }
  })
}

function photoPreview(file, letter, options, activityUrl) {
  const number = formatLetterNumber(letter.number)
  view('photo-preview', `${heading('你的圣诞拍立得', '照片预览')}
    <img class="photo-image" width="1080" height="1350" alt="">
    <div class="action-dock">
      <div class="actions">
        <a id="download" class="button primary" download>${icon('download')}保存照片</a>
        <button id="file-share" class="button secondary" type="button" hidden>分享照片</button>
        <button id="retake" class="quiet" type="button">${icon('back')}重新拍摄</button>
      </div>
      <p class="hint">满意就保存照片。下载没有开始时，可以长按图片保存。</p>
      ${activityUrl ? `<p class="hint">把照片发给朋友，或单独发同题写信链接。扫码和打开链接都会带入这道题。</p>
        ${localPreview ? '<p class="hint">当前二维码用于本机预览。发给朋友前，请从对外开放的站点重新生成。</p>' : ''}` : ''}
      <p class="error" id="share-error" role="alert"></p>
      <button class="quiet photo-invite" id="photo-invite" type="button">${activityUrl ? `${icon('copy')}复制同题写信链接` : `${icon('share')}分享活动邀请`}</button>
      ${activityUrl ? '<p class="notice" id="link-feedback" role="status"></p>' : ''}
    </div>`)
  photoObjectUrl = URL.createObjectURL(file)
  const preview = $('.photo-image')
  preview.alt = activityUrl
    ? `「${normalize(options.title, 'title')}」拍立得，含圣诞树和同题写信二维码`
    : `${number ? `${number} · ` : ''}拍立得照片，含圣诞树、专属星与信件落款`
  preview.src = photoObjectUrl
  $('#download').href = photoObjectUrl
  $('#download').download = file.name
  $('#retake').addEventListener('click', () => renderCamera(letter, options))
  $('#photo-invite').addEventListener('click', activityUrl
    ? () => copyText(activityUrl, '同题写信链接')
    : showActivityInvite)
  const share = $('#file-share')
  try { share.hidden = !navigator.canShare?.({ files: [file] }) } catch { return }
  share.addEventListener('click', async () => {
    try { await navigator.share({ files: [file] }) }
    catch (error) {
      if (error.name !== 'AbortError' && share.isConnected) $('#share-error').textContent = '请用保存照片或长按原图下载。'
    }
  })
}

function renderManage(letter, access) {
  const current = sequence
  const path = `/api/letters/${access.id}`
  const token = access.token
  let revision = letter.revision
  let needsReload = false
  view('manage', `${heading('管理这封信', '寄信人',
    '在这里改称呼、落款或正文，保存后朋友可以用原收信链接读到新版。')}
    <div class="manage-grid">
      <section class="manage-edit" aria-label="编辑来信">
        <form class="letter compose-paper" id="edit" novalidate>
          ${fields()}
          <div class="actions"><button class="button primary" id="save-edit" type="submit">保存修改</button></div>
          <p class="error" id="manage-error" role="alert"></p>
          <p class="notice" id="saved" role="status"></p>
        </form>
        <div class="box" id="conflict" hidden>
          <h2>另一个设备已保存修改</h2>
          <p class="hint">保留此页上的草稿，加载对方已保存的内容后，再决定是否提交。</p>
          <button class="button secondary" id="latest" type="button">保留草稿并加载最新版本</button>
          <div id="comparison"></div>
        </div>
      </section>
      <aside class="manage-tools">
        <section class="box">
          <h2>信件链接</h2>
          <p class="meta" id="sent-date"></p>
          <p class="hint">收信链接和二维码发给朋友。管理链接用来编辑或撤回，留给自己。</p>
          <div class="actions">
            <button id="copy-read" class="button secondary" type="button">${icon('copy')}复制收信链接</button>
            <button id="qr" class="button secondary" type="button">收信二维码</button>
            <button id="copy-manage" class="quiet" type="button">复制管理链接</button>
          </div>
          <label class="check"><input type="checkbox" id="remember" aria-describedby="remember-hint">在此设备记住</label>
          <p class="hint" id="remember-hint">勾选后，下次可从「我写过的信」打开这个管理页。</p>
          <p class="notice" id="link-feedback" role="status"></p>
        </section>
        <details class="disclosure">
          <summary>撤回选项</summary>
          <p class="hint">撤回会使收信链接立即失效。朋友已保存的照片仍在对方设备上。</p>
          <button class="button danger" id="revoke" type="button">撤回来信</button>
        </details>
      </aside>
    </div>`)
  const form = $('#edit')
  const save = $('#save-edit')
  const revoke = $('#revoke')
  const latest = $('#latest')
  const conflict = $('#conflict')
  const comparison = $('#comparison')
  const errorBox = $('#manage-error')
  const status = $('#saved')
  const manageLink = location.pathname + location.hash
  setupFields(form, letter)
  remember($('#remember'), manageLink)
  $('#sent-date').textContent = [formatLetterNumber(letter.number), `寄于 ${letter.sentDay}`, `${letter.expiresDay} 到期`].filter(Boolean).join(' · ')
  $('#copy-read').addEventListener('click', () => copyLink(letter.readLink, '收信链接'))
  $('#copy-manage').addEventListener('click', () => copyLink(manageLink, '管理链接'))
  $('#qr').addEventListener('click', () => showQr(letter.readLink))

  function lock(locked) {
    save.disabled = locked || needsReload
    revoke.disabled = latest.disabled = locked
    for (const field of Object.keys(labels)) form.elements[field].readOnly = locked
  }

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (needsReload || save.disabled) return
    errorBox.textContent = status.textContent = ''
    const value = formValue(form)
    if (!value) return
    lock(true)
    save.textContent = '正在保存…'
    try {
      const saved = await api(path, { method: 'PATCH', token, input: { ...value, revision } })
      if (current !== sequence) return
      revision = saved.revision
      conflict.hidden = true
      comparison.replaceChildren()
      status.textContent = '已保存，原收信链接仍然可以打开。'
    } catch (error) {
      if (current !== sequence) return
      if (error.code === 'edit_conflict') {
        needsReload = true
        conflict.hidden = false
        comparison.replaceChildren()
        latest.disabled = false
        latest.focus()
      } else errorBox.textContent = error.message
    } finally {
      lock(false)
      save.textContent = '保存修改'
    }
  })

  latest.addEventListener('click', async () => {
    lock(true)
    errorBox.textContent = ''
    try {
      const value = await api(`${path}/manage`, { token })
      if (current !== sequence) return
      revision = value.revision
      needsReload = false
      comparison.innerHTML = `<p class="meta">已保存的版本</p>${letterMarkup()}`
      fillLetter(value, comparison)
      status.textContent = '草稿仍在输入框中。请对照已保存的版本，再提交你的修改。'
    } catch (error) { errorBox.textContent = error.message }
    finally { lock(false) }
  })

  revoke.addEventListener('click', () => {
    openDialog('撤回这封信？', `<p>撤回后，收信链接无法再次打开，服务端将清除正文。对方已保存的照片仍会留在设备上。</p>
      <button class="button danger" id="confirm-revoke" type="button">确认撤回</button>
      <p class="error" role="alert"></p>`)
    const confirm = $('#confirm-revoke', dialogBody)
    const dialogError = $('.error', dialogBody)
    dialog.querySelector('form button').focus()
    confirm.addEventListener('click', async () => {
      confirm.disabled = true
      lock(true)
      try {
        await api(path, { method: 'DELETE', token })
        saveLocal(stored().filter(entry => entry.id !== access.id))
        if (current === sequence) {
          view('revoked', `${heading('信件已撤回', '寄信人')}
            <p class="intro">收信链接已失效。如果想重新送出祝福，可以写一封新信。</p>
            <div class="actions">
              <a class="button primary" href="/write">写一封新信</a>
              <a class="button secondary" href="/sent">查看我写过的信</a>
            </div>`)
        }
      } catch (error) {
        if (current !== sequence) return
        if (dialog.open && dialogError.isConnected) dialogError.textContent = error.message
        errorBox.textContent = error.message
        confirm.disabled = false
        lock(false)
      }
    })
  })
}

function renderArchive() {
  const current = sequence
  view('archive', `${heading('我写过的信', '本机寄件',
    '点一封信可打开管理页。换设备后，可以用之前保存的管理链接找回。')}
    <section class="box archive-list" aria-labelledby="archive-title">
      <h2 id="archive-title">此设备记住的信</h2>
      <p class="hint" id="empty" hidden>这台设备还没有记住任何信。寄信或打开管理页时，可以勾选「在此设备记住」。</p>
      <p class="hint" id="local-only" hidden>移除本机入口只会从这台设备的列表里移走这封信。之后仍可用管理链接打开。</p>
      <ul class="list" aria-label="本机寄信列表"></ul>
    </section>
    <details class="disclosure archive-recover" id="recover-options">
      <summary>用管理链接找回一封信</summary>
      <form id="recover">
        <div class="field"><label for="management-url">管理链接</label>
          <input id="management-url" autocomplete="off" spellcheck="false" placeholder="粘贴完整链接" aria-describedby="recover-hint recover-error" required>
          <p class="hint" id="recover-hint">请粘贴你寄信时保存的完整管理链接。</p>
        </div>
        <p class="error" id="recover-error" role="alert"></p>
        <div class="actions"><button class="button primary" type="submit">打开管理链接${icon('next')}</button></div>
      </form>
    </details>
    <div class="actions archive-actions"><a class="button secondary" href="/write">写一封新信${icon('next')}</a></div>`)
  const form = $('#recover')
  const field = $('#management-url', form)
  const error = $('#recover-error', form)
  field.addEventListener('input', () => {
    field.removeAttribute('aria-invalid')
    error.textContent = ''
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    let url
    try { url = new URL(field.value.trim(), location.origin) } catch {}
    const access = url && identify(url.pathname, url.hash)
    if (!url || url.origin !== location.origin || access?.kind !== 'm') {
      error.textContent = '请粘贴本站完整的管理链接。'
      field.setAttribute('aria-invalid', 'true')
      field.focus()
      return
    }
    navigate(url.pathname + url.hash)
  })
  const entries = stored()
  $('#empty').hidden = entries.length > 0
  $('#local-only').hidden = entries.length === 0
  $('#recover-options').open = entries.length === 0
  for (const { id, token } of entries) {
    const item = document.createElement('li')
    item.className = 'box'
    item.innerHTML = `<div><a class="archive-letter">打开管理页</a><p class="meta">正在读取…</p></div>
      <button class="quiet" type="button">移除本机入口</button>`
    const link = $('a', item)
    link.href = `/m/${id}#k=${token}`
    $('button', item).addEventListener('click', () => {
      if (saveLocal(stored().filter(entry => entry.id !== id))) {
        const nextLink = $('a', item.nextElementSibling || item.previousElementSibling || item)
        item.remove()
        const isEmpty = !$('.list li')
        $('#empty').hidden = !isEmpty
        $('#local-only').hidden = isEmpty
        if (nextLink.isConnected) nextLink.focus()
        else {
          $('#recover-options').open = true
          $('#recover-options summary').focus()
        }
        speak('已移除本机入口')
      } else speak('无法移除本机入口')
    })
    $('.list').append(item)
    api(`/api/letters/${id}/manage`, { token }).then(letter => {
      if (current !== sequence || !item.isConnected) return
      link.textContent = `给 ${letter.to} 的信`
      $('.meta', item).textContent = [formatLetterNumber(letter.number), letter.sentDay, `${letter.expiresDay} 到期`].filter(Boolean).join(' · ')
    }).catch(error => {
      if (item.isConnected) $('.meta', item).textContent = error.status === 404 ? unavailable : '读取失败，可尝试打开管理页'
    })
  }
}

function renderUnavailable(message = unavailable, retry = false) {
  view('unavailable', `${heading(unavailable, '星星来信')}
    <p class="intro"></p>
    <div class="actions"><a class="button secondary" href="/">返回首页</a>
      ${retry ? '<button class="button primary" id="retry" type="button">重新读取</button>' : ''}
    </div>`)
  $('.intro', panel).textContent = message === unavailable
    ? '请确认打开的是完整链接。如果信件已经到期或被撤回，可以请寄信人重新写一封。'
    : message
  $('#retry')?.addEventListener('click', () => openRoute())
}

async function openRoute(reply, initial = false) {
  const current = ++sequence
  const path = location.pathname.replace(/\/$/, '') || '/'
  recordNavigation(path)
  if (path === '/') return renderHome(initial)
  if (path === '/write') {
    const prompt = storyPrompt(new URLSearchParams(location.search).get('prompt'))
    const receipt = readReceipt()
    if (receipt) return renderDelivered(receipt.result, receipt.prompt)
    const saved = readDraft()
    if (!saved) return startDraft(reply, prompt)
    if (!reply && (!prompt || prompt.id === saved.source)) return resumeDraft(saved)
    view('write', `${heading('此浏览器有一份草稿', '写信', '你可以继续之前的草稿，或清除草稿后开始这封新信。')}
      <div class="actions">
        <button class="button primary" id="resume-draft" type="button">继续草稿</button>
        <button class="button secondary" id="new-draft" type="button">开始新信</button>
      </div>`)
    $('#resume-draft').addEventListener('click', () => {
      const source = storyPrompt(saved.source)
      history.replaceState(null, '', source ? storyWritePath(source) : '/write')
      resumeDraft(saved)
    })
    $('#new-draft').addEventListener('click', () => confirmDiscard(() => startDraft(reply, prompt),
      Number.isSafeInteger(saved.attempt?.started)))
    return
  }
  if (path === '/sent') return renderArchive()
  const access = identify(path)
  if (!access) return renderUnavailable()
  view('loading', `${heading('正在寻找这封信', '星星来信')}<p class="meta" role="status">正在读取…</p>`)
  try {
    const value = await api(`/api/letters/${access.id}${access.kind === 'm' ? '/manage' : ''}`, { token: access.token })
    if (current !== sequence) return
    if (access.kind === 'm') renderManage(value, access)
    else renderClosed(value, access)
  } catch (error) {
    if (current === sequence) renderUnavailable(error.message, error.status !== 404)
  }
}

$('.skip').addEventListener('click', event => {
  event.preventDefault()
  focusHeading(false)
})
document.addEventListener('click', event => {
  const link = event.target.closest('a')
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const url = link.getAttribute('href')
  if (!url || !['/', '/write', '/sent'].includes(url.split('?')[0])) return
  event.preventDefault()
  navigate(url)
})
dialog.addEventListener('close', releasePoster)
window.addEventListener('popstate', () => openRoute())
window.addEventListener('pageshow', event => { if (event.persisted) openRoute() })
openRoute(undefined, true)
