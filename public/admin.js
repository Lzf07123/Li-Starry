const $ = selector => document.querySelector(selector)
const login = $('#analytics-login')
const submit = login.querySelector('button[type="submit"]')
const credential = $('#analytics-token')
const loginError = $('#analytics-login-error')
const dashboard = $('#analytics-dashboard')
const period = $('#analytics-days')
const logout = $('#analytics-logout')
const refresh = $('#analytics-refresh')
const status = $('#analytics-status')
const chart = $('#analytics-chart')
const integer = new Intl.NumberFormat('zh-CN')
const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const pageNames = { home: '活动首页', write: '写信页', receive: '收信页', archive: '本机寄件', manage: '管理信件' }

$('#analytics-token-hint').textContent = '输入部署时配置的后台口令（至少 16 个字符）。登录后可按周期查看访问数据。'
dashboard.querySelector('.analytics-toolbar').insertAdjacentHTML('afterend',
  '<p class="hint" id="analytics-period-hint">选择统计周期后，所有图表会自动更新。点「刷新」重新读取当前周期的数据。</p>')
period.setAttribute('aria-describedby', 'analytics-period-hint')
$('#analytics-trend-heading').insertAdjacentHTML('afterend',
  '<p class="hint">柱形是浏览量，折线是访客数。想看某一天的具体数值，可展开「每日明细」。</p>')
$('#analytics-pages-heading').insertAdjacentHTML('afterend',
  '<p class="hint">按各页面的打开次数排序。每次刷新也计作一次浏览。</p>')
$('.analytics-method').textContent = '每次浏览都计入浏览量。同一浏览器在所选周期内计为一位独立访客。人均浏览按能识别访客的浏览记录计算。'

let token = ''
let pending
let currentTraffic

function renderChart() {
  if (!currentTraffic?.views) {
    chart.innerHTML = '<p class="analytics-empty">所选周期内暂无访问记录。</p>'
    return
  }

  const { daily } = currentTraffic
  const width = Math.max(240, chart.clientWidth)
  const height = 240
  const bottom = 207
  const top = 14
  const axisStep = Math.ceil(Math.max(...daily.map(row => row.views)) / 4)
  const axisMax = axisStep * 4
  const left = Math.max(30, integer.format(axisMax).length * 8 + 12)
  const spacing = (width - left - 10) / daily.length
  const barWidth = Math.min(32, spacing * .68)
  const x = index => left + (index + .5) * spacing
  const y = count => bottom - count / axisMax * (bottom - top)
  const guides = Array.from({ length: 5 }, (_, index) => {
    const count = index * axisStep
    return `<line class="analytics-gridline" x1="${left}" x2="${width - 10}" y1="${y(count)}" y2="${y(count)}"/>
      <text x="${left - 8}" y="${y(count) + 4}" text-anchor="end">${integer.format(count)}</text>`
  }).join('')
  const columns = daily.map((row, index) => `<rect class="analytics-bar" x="${x(index) - barWidth / 2}" y="${y(row.views)}" width="${barWidth}" height="${bottom - y(row.views)}" rx="${Math.min(3, barWidth / 3)}"/>`).join('')
  const points = daily.map((row, index) => `${x(index)},${y(row.visitors)}`).join(' ')
  const labelCount = Math.min(daily.length, Math.max(2, Math.floor((width - left) / 77)))
  const labels = Array.from({ length: labelCount }, (_, index) => {
    const dayIndex = Math.round(index * (daily.length - 1) / (labelCount - 1))
    const label = daily[dayIndex].day.slice(5).replace('-', '/')
    const point = Math.min(width - 24, Math.max(left + 9, x(dayIndex)))
    return `<text x="${point}" y="230" text-anchor="middle">${label}</text>`
  }).join('')
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="每日浏览量和独立访客趋势，可展开每日明细查看数值">
    ${guides}${columns}<polyline class="analytics-line" points="${points}"/>${labels}
  </svg>`
}

function renderTraffic(traffic) {
  currentTraffic = traffic
  $('#analytics-range').textContent = `${traffic.start} 至 ${traffic.end} · 北京时间`
  $('#analytics-views').textContent = integer.format(traffic.views)
  $('#analytics-visitors').textContent = integer.format(traffic.visitors)
  const trackedAverage = traffic.trackedViews / traffic.visitors
  $('#analytics-average').textContent = traffic.visitors ? decimal.format(trackedAverage) : '—'
  $('#analytics-daily').innerHTML = traffic.daily.map(row => `<tr><th scope="row">${row.day}</th><td>${integer.format(row.views)}</td><td>${integer.format(row.visitors)}</td></tr>`).join('')
  $('#analytics-pages').innerHTML = traffic.pages.length
    ? traffic.pages.map(({ page, views }) => `<li><div><span>${pageNames[page]}</span><strong>${integer.format(views)}</strong></div>
      <progress value="${views}" max="${traffic.views}" aria-hidden="true"></progress></li>`).join('')
    : '<li class="analytics-empty">所选周期内暂无访问记录。</li>'
  renderChart()
}

function showLogin(message = '') {
  const request = pending
  pending = undefined
  request?.abort()
  token = ''
  currentTraffic = undefined
  dashboard.hidden = logout.hidden = true
  login.hidden = false
  submit.disabled = refresh.disabled = false
  status.textContent = ''
  for (const id of ['analytics-range', 'analytics-views', 'analytics-visitors', 'analytics-average', 'analytics-chart', 'analytics-daily', 'analytics-pages', 'analytics-error']) {
    $(`#${id}`).replaceChildren()
  }
  loginError.textContent = message
  credential.value = ''
  credential.focus()
}

async function loadTraffic(access) {
  pending?.abort()
  const request = new AbortController()
  pending = request
  const timeout = setTimeout(() => request.abort(), 12_000)
  const errorBox = $('#analytics-error')
  loginError.textContent = errorBox.textContent = ''
  submit.disabled = refresh.disabled = true
  status.textContent = '正在读取访问统计'
  try {
    const response = await fetch(`/api/admin/traffic?days=${period.value}`, {
      headers: { Authorization: `Bearer ${access}`, Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: request.signal,
    })
    const data = await response.json()
    if (request !== pending) return
    if (response.status === 401) {
      showLogin(data.message)
      return
    }
    if (!response.ok) throw new Error(data.message)
    const fromLogin = login.hidden === false
    token = access
    credential.value = ''
    login.hidden = true
    dashboard.hidden = logout.hidden = false
    renderTraffic(data)
    status.textContent = '访问统计已更新'
    if (fromLogin) period.focus()
  } catch (error) {
    if (request !== pending) return
    const unavailable = request.signal.aborted || error instanceof TypeError || error instanceof SyntaxError
    const message = unavailable ? '暂时无法读取统计，请重试。' : error.message
    if (login.hidden) errorBox.textContent = message
    else loginError.textContent = message
    status.textContent = ''
  } finally {
    clearTimeout(timeout)
    if (request === pending) {
      pending = undefined
      submit.disabled = refresh.disabled = false
    }
  }
}

login.addEventListener('submit', event => {
  event.preventDefault()
  const access = credential.value.trim()
  if (!/^[\x20-\x7e]{16,}$/.test(access)) {
    loginError.textContent = '请输入至少 16 个字符的口令，使用英文字母、数字、符号或空格。'
    return
  }
  loadTraffic(access)
})
period.addEventListener('change', () => loadTraffic(token))
refresh.addEventListener('click', () => loadTraffic(token))
logout.addEventListener('click', () => showLogin())
new ResizeObserver(() => {
  if (!dashboard.hidden) renderChart()
}).observe(chart)
