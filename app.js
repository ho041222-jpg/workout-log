import { EXERCISES, PARTS, isCardio } from './exercises.js'
import { kg, cardioText, load, weekday, dayText, FIELDS, fieldsOf, migrate, parseValue, volume, cardio, strength, setCount, stepValue, newestFirst, lastSets, topSet, doneExercises, progress, newExercise, fromRoutine, finish, addDays, weekStart, weekReport } from './log.js'

const KEY = 'workout-log'
const $ = id => document.getElementById(id)
const today = () => new Date().toLocaleDateString('sv') // sv 로캘은 현지 날짜를 YYYY-MM-DD로 준다.
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const korean = date => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`
const dot = part => `<i class="dot p${PARTS.indexOf(part)}"></i>`

let state
try {
  state = migrate(JSON.parse(localStorage.getItem(KEY)))
} catch (error) {
  // 빈 상태로 시작하면 다음 저장 때 기존 기록을 덮어쓰므로 여기서 멈춘다.
  document.body.innerHTML = '<p class="fatal" role="alert">저장된 기록을 읽지 못했어요.<br>기록을 지키기 위해 화면을 멈췄습니다. 앱을 지우지 말고, 완전히 닫았다가 다시 열어 주세요.</p>'
  throw error
}
let week = weekStart(today())
let openId = null // 열어 둔 지난 운동. null이면 진행 중인 운동이다.
let openCell = null // 빠른 버튼을 펼친 칸. cellKey 값이다.
let openRoutineId = null
let part = PARTS[0]

function save(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    alert('저장하지 못했습니다. 휴대폰 저장공간이나 브라우저 설정을 확인해 주세요.')
    return false
  }
  state = next
  return true
}

const current = () => (openId ? state.workouts.find(w => w.id === openId) : state.active)
const saveCurrent = workout => save(openId
  ? { ...state, workouts: state.workouts.map(w => (w.id === openId ? workout : w)) }
  : { ...state, active: workout })
const saveSets = (index, change) => saveCurrent({
  ...current(), exercises: current().exercises.map((e, i) => (i === index ? { ...e, sets: change(e.sets) } : e)),
})

// ── 홈 ──
function chartHtml(days) {
  const max = Math.max(...days.map(d => d.volume))
  const columns = days.map(d => {
    const bars = d.parts.filter(p => p.volume).map(p => `<i class="p${PARTS.indexOf(p.part)}" style="flex-grow:${p.volume}"></i>`).join('')
    return `<div class="col"><small>${d.volume ? d.volume.toLocaleString('ko-KR') : ''}</small>
      <div class="stack" style="height:${max ? (d.volume / max) * 100 : 0}px">${bars}</div>
      <span class="${d.date === today() ? 'today' : ''}">${weekday(d.date)}</span></div>`
  }).join('')
  const label = days.map(d => `${weekday(d.date)} ${kg(d.volume)}`).join(', ')
  return `<div class="chart" role="img" aria-label="요일별 볼륨: ${label}">${columns}</div>`
}

function reportHtml() {
  const report = weekReport(state.workouts, week)
  const before = weekReport(state.workouts, addDays(week, -7)).volume
  const change = before ? Math.round((report.volume / before - 1) * 100) : 0
  const compare = before ? `지난주 ${kg(before)} 대비 ${change > 0 ? '+' : ''}${change}%` : `완료한 세트 ${report.sets}개`
  const legend = report.parts.map(p => `<li>${dot(p.part)}<span>${p.part}<b>${kg(p.volume)}</b><small>${p.sets}세트</small></span></li>`).join('')
  return `<span class="muted">주간 볼륨</span><strong class="hero">${kg(report.volume)}</strong><span class="muted">${compare}</span>
    ${chartHtml(report.days)}${legend ? `<ul class="legend">${legend}</ul>` : ''}
    ${report.cardio.minutes ? `<p class="cardio">${dot('유산소')}유산소<b>${cardioText(report.cardio)}</b></p>` : ''}`
}

function historyHtml() {
  const rows = newestFirst(state.workouts.filter(w => weekStart(w.date) === week)).map(w => {
    const sets = setCount(w.exercises)
    const aerobic = cardio(w.exercises)
    const details = [sets && `${sets}세트`, aerobic.minutes && `유산소 ${cardioText(aerobic)}`].filter(Boolean).join(' · ')
    const names = w.exercises.map(e => esc(e.name)).join(', ')
    return `<li><button class="line" data-id="${w.id}"><span>${korean(w.date)} ${weekday(w.date)}요일<small>${names}</small><small>${details}</small></span><b>${sets ? kg(volume(w.exercises)) : `${aerobic.minutes}분`}</b></button></li>`
  }).join('') || '<li class="line empty">이 주에는 기록이 없어요</li>'
  const link = state.workouts.length ? '<button class="accent" data-list>종목별 변화</button>' : ''
  return `<div class="title"><h2>운동 기록</h2>${link}</div><ul class="group">${rows}</ul>`
}

function routinesHtml() {
  const rows = state.routines.map(r =>
    `<li><button class="line" data-id="${r.id}"><span>${esc(r.name)}<small>${r.exercises.map(e => esc(e.name)).join(', ')}</small></span></button></li>`).join('')
    || '<li class="line empty">운동 화면에서 ‘루틴으로 저장’을 누르면 여기에 모여요</li>'
  return `<div class="title"><h2>내 루틴</h2></div><ul class="group">${rows}</ul>`
}

function renderHome() {
  const thisWeek = weekStart(today())
  $('weekTitle').textContent = week === thisWeek ? '이번 주' : `${korean(week)} – ${korean(addDays(week, 6))}`
  $('next').disabled = week >= thisWeek
  $('report').innerHTML = reportHtml()
  $('history').innerHTML = historyHtml()
  $('routines').innerHTML = routinesHtml()
  $('start').textContent = state.active ? '운동 계속하기' : '운동 시작'
}

// ── 운동 화면 ──
const cellKey = ({ i, n, field }) => `${i}-${n}-${field}`

function quickButtons(n, field) {
  const { steps, unit } = FIELDS[field]
  return [...steps.map(by => -by).reverse(), ...steps].map(by =>
    `<button type="button" data-act="step" data-by="${by}" aria-label="${n + 1}세트 ${Math.abs(by)}${unit} ${by > 0 ? '추가' : '빼기'}">${by > 0 ? '+' : '−'}${Math.abs(by)}</button>`).join('')
}

// 펼침 효과가 끊기지 않도록 다시 그리지 않고 여닫기만 한다.
function showQuick(cell) {
  openCell = cell
  for (const input of $('exercises').querySelectorAll('input')) {
    const open = cellKey(input.dataset) === cell
    input.parentElement.classList.toggle('active', open)
    input.readOnly = !open // iOS는 누르는 순간 잠금이 풀려 있어야 키보드를 띄운다.
    if (open) input.closest('.set').nextElementSibling.firstElementChild.innerHTML = quickButtons(Number(input.dataset.n), input.dataset.field)
  }
  for (const quick of document.querySelectorAll('.quick')) {
    const open = Boolean(quick.previousElementSibling.querySelector('.active'))
    quick.classList.toggle('open', open)
    quick.inert = !open
  }
}

// 처음 누르면 버튼만, 한 번 더 누르면 키보드를 띄운다.
function tapCell(input) {
  if (cellKey(input.dataset) === openCell) return input.select()
  input.blur()
  showQuick(cellKey(input.dataset))
}

function cellHtml(s, i, n, field) {
  const { label, unit, min, integer } = FIELDS[field]
  return `<label><input type="number" readonly inputmode="${integer ? 'numeric' : 'decimal'}" min="${min}" step="${integer ? 1 : 'any'}" placeholder="0" value="${s[field] || ''}" data-i="${i}" data-n="${n}" data-field="${field}" aria-label="${n + 1}세트 ${label}">${unit}</label>`
}

function exerciseHtml(e, i) {
  const last = lastSets(state.workouts.filter(w => w.id !== openId), e)
  const sets = e.sets.map((s, n) => `<div class="set${s.done ? ' done' : ''}">
    <span>${n + 1}</span>
    ${fieldsOf(e.part).map(field => cellHtml(s, i, n, field)).join('')}
    ${openId ? '' : `<button type="button" class="check" data-act="check" data-i="${i}" data-n="${n}" aria-pressed="${s.done}" aria-label="${n + 1}세트 완료"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l5 5 9-11"/></svg></button>`}
  </div><div class="quick"><div></div></div>`).join('')
  return `<section class="exercise"><div class="exercise-head">${dot(e.part)}<h3>${last ? `<button type="button" data-act="progress" data-i="${i}">${esc(e.name)}<small>최근 ${load(topSet(last, e.part), e.part)} ›</small></button>` : `${esc(e.name)}<small>첫 기록</small>`}</h3>
      <button type="button" class="danger" data-act="remove" data-i="${i}" aria-label="${esc(e.name)} 빼기">빼기</button></div>
    ${sets}
    <div class="set-buttons"><button type="button" data-act="less" data-i="${i}" ${e.sets.length === 1 ? 'disabled' : ''}>− 세트</button><button type="button" data-act="more" data-i="${i}">+ 세트</button></div></section>`
}

function renderStats() {
  const { exercises } = current()
  const total = strength(exercises).flatMap(e => e.sets).length
  const aerobic = cardio(exercises)
  const onlyCardio = exercises.length > 0 && !total
  $('stats').innerHTML = (onlyCardio ? '' : `<span><b>${kg(volume(exercises))}</b> 볼륨</span><span><b>${setCount(exercises)}</b>${openId ? '' : ` / ${total}`} 세트</span>`)
    + (onlyCardio || aerobic.minutes ? `<span><b>${aerobic.minutes}분</b> 유산소</span>` : '')
}

function renderSession() {
  const w = current()
  $('exercises').innerHTML = w.exercises.map(exerciseHtml).join('') || '<p class="hint">종목을 추가해 운동을 시작하세요</p>'
  $('sessionTitle').textContent = `${korean(w.date)} ${weekday(w.date)}요일`
  $('finish').hidden = Boolean(openId)
  $('dateRow').hidden = !openId
  $('date').value = w.date
  $('date').max = today()
  $('saveRoutine').hidden = !w.exercises.length
  $('discard').textContent = openId ? '기록 삭제' : '운동 취소'
  showQuick(openCell)
  renderStats()
}

function openSession(id) {
  openId = id
  openCell = null
  renderSession()
  $('session').showModal()
  $('session').scrollTop = 0
}

function begin(exercises) {
  const active = { id: crypto.randomUUID(), date: today(), start: Date.now(), exercises }
  if (!save({ ...state, active })) return
  openSession(null)
  if (!exercises.length) openPicker()
}

const saveSet = (i, n, patch) => saveSets(i, sets => sets.map((s, k) => (k === n ? { ...s, ...patch } : s)))

function toggleSet(button) {
  const [i, n] = [Number(button.dataset.i), Number(button.dataset.n)]
  const done = !current().exercises[i].sets[n].done
  if (!saveSet(i, n, { done })) return
  button.setAttribute('aria-pressed', done)
  button.closest('.set').classList.toggle('done', done)
  showQuick(null)
  renderStats()
}

function quickStep(by) {
  const input = $('exercises').querySelector('.active input')
  const { i, n, field } = input.dataset
  const value = parseValue(field, stepValue(field, current().exercises[i].sets[n][field], by))
  if (value === null || !saveSet(Number(i), Number(n), { [field]: value })) return
  input.value = value || ''
  input.setAttribute('aria-invalid', false)
  renderStats()
}

function changeExercise({ act, i }) {
  const index = Number(i)
  const { exercises } = current()
  const { name, sets } = exercises[index]
  if (act === 'more') saveSets(index, s => [...s, { ...s.at(-1), done: Boolean(openId) }])
  if (act === 'less' && (!sets.at(-1).done || confirm('완료한 마지막 세트를 뺄까요?'))) saveSets(index, s => s.slice(0, -1)) && (openCell = null)
  if (act === 'remove') {
    if (openId && exercises.length === 1) return alert('마지막 종목이에요. 아래의 ‘기록 삭제’를 이용해 주세요.')
    if (confirm(`${name}을(를) 이 운동에서 뺄까요?`) && saveCurrent({ ...current(), exercises: exercises.filter((_, k) => k !== index) })) openCell = null
  }
  renderSession()
}

function editField(input) {
  const { i, n, field } = input.dataset
  const value = input.validity.badInput ? null : parseValue(field, input.value)
  input.setAttribute('aria-invalid', value === null)
  if (value === null) return
  saveSet(Number(i), Number(n), { [field]: value })
  renderStats()
}

function finishActive() {
  const left = state.active.exercises.flatMap(e => e.sets).filter(s => !s.done).length
  const done = finish(state.active)
  if (!done) return alert('완료한 세트가 없어요. 세트 오른쪽의 체크를 눌러 주세요.')
  if (!confirm(left ? `체크하지 않은 세트 ${left}개는 저장되지 않아요. 운동을 마칠까요?` : '운동을 마칠까요?')) return
  if (!save({ ...state, active: null, workouts: [...state.workouts, done] })) return
  week = weekStart(done.date)
  $('session').close()
}

function discard() {
  if (!confirm(openId ? '이 기록을 삭제할까요? 되돌릴 수 없습니다.' : '진행 중인 운동을 저장하지 않고 취소할까요?')) return
  const next = openId ? { ...state, workouts: state.workouts.filter(w => w.id !== openId) } : { ...state, active: null }
  if (save(next)) $('session').close()
}

function saveRoutine() {
  const name = prompt('루틴 이름')?.trim()
  if (!name) return
  const exercises = current().exercises.map(e => ({ ...e, sets: e.sets.map(({ done, ...values }) => values) }))
  if (save({ ...state, routines: [...state.routines, { id: crypto.randomUUID(), name: name.slice(0, 30), exercises }] })) alert('루틴을 저장했어요.')
}

// ── 종목 고르기 ──
function renderPicker() {
  const used = [...state.workouts, ...state.routines].flatMap(x => x.exercises).filter(e => e.part === part).map(e => e.name)
  $('parts').innerHTML = '<legend hidden>부위</legend>' + PARTS.map(p =>
    `<label><input type="radio" name="part" value="${p}" ${p === part ? 'checked' : ''}>${dot(p)}${p}</label>`).join('')
  $('choices').innerHTML = [...new Set([...EXERCISES[part], ...used])].map(name =>
    `<li><button type="button" class="line" data-name="${esc(name)}"><span>${esc(name)}</span></button></li>`).join('')
}

function openPicker() {
  renderPicker()
  $('customForm').reset()
  $('picker').showModal()
}

function pick(name) {
  const added = newExercise(name, part, state.workouts.filter(w => w.id !== openId))
  // 지난 기록을 고칠 때는 체크 버튼이 없으므로 완료한 세트로 넣는다.
  const exercise = { ...added, sets: added.sets.map(s => ({ ...s, done: Boolean(openId) })) }
  if (!saveCurrent({ ...current(), exercises: [...current().exercises, exercise] })) return
  $('picker').close()
  renderSession()
  $('exercises').lastElementChild.scrollIntoView({ block: 'center' })
}

// ── 종목 순서: 이름을 길게 눌러 끈다 ──
const HOLD_MS = 350
const HOLD_SLOP = 8 // 누르는 동안 이만큼 움직이면 스크롤로 본다.
const EDGE = 110 // 화면 끝에서 이 거리 안이면 자동으로 스크롤한다.
let hold = null // 길게 누르기를 기다리는 손가락
let drag = null

function startDrag(section, y) {
  const list = $('exercises')
  const session = $('session')
  const top = section.offsetTop - session.scrollTop
  document.activeElement.blur()
  showQuick(null)
  list.classList.add('sorting')
  // 접히면서 위로 올라간 만큼 내려, 잡은 종목이 손가락 아래에 머물게 한다.
  session.scrollTop = section.offsetTop - top
  list.style.marginTop = `${Math.max(0, top + session.scrollTop - section.offsetTop)}px`
  section.classList.add('dragging')
  drag = { section, y, grab: y + session.scrollTop - section.offsetTop, original: [...list.children] }
  requestAnimationFrame(followFinger)
}

function swapWith(sibling, place) {
  const before = sibling.offsetTop
  place()
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  sibling.animate([{ transform: `translateY(${before - sibling.offsetTop}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' })
}

// 누르고 있는 요소를 DOM에서 옮기면 터치가 끊길 수 있어 이웃을 옮긴다.
function followFinger() {
  if (!drag) return
  const { section, y, grab } = drag
  const session = $('session')
  if (y < EDGE + $('stats').offsetHeight) session.scrollTop -= 6
  if (y > innerHeight - EDGE) session.scrollTop += 6
  const top = y + session.scrollTop - grab
  const { previousElementSibling: above, nextElementSibling: below } = section
  if (above && top < above.offsetTop + above.offsetHeight / 2) swapWith(above, () => section.after(above))
  else if (below && top + section.offsetHeight > below.offsetTop + below.offsetHeight / 2) swapWith(below, () => section.before(below))
  section.style.transform = `translateY(${top - section.offsetTop}px)`
  requestAnimationFrame(followFinger)
}

function endDrag() {
  const { section, y, grab, original } = drag
  const list = $('exercises')
  const order = [...list.children].map(el => original.indexOf(el))
  const to = order.indexOf(original.indexOf(section))
  drag = null
  saveCurrent({ ...current(), exercises: order.map(i => current().exercises[i]) })
  list.classList.remove('sorting')
  list.style.marginTop = ''
  renderSession()
  $('session').scrollTop = list.children[to].offsetTop - (y - grab)
  list.animate([{ opacity: .4 }, { opacity: 1 }], 200)
}

function cancelHold() {
  clearTimeout(hold?.timer)
  hold = null
}

$('exercises').addEventListener('touchstart', e => {
  cancelHold()
  const head = e.target.closest('.exercise-head')
  if (drag || !head || e.touches.length > 1 || e.target.closest('[data-act=remove]') || current().exercises.length < 2) return
  const y = e.touches[0].clientY
  hold = { y, timer: setTimeout(() => { hold = null; startDrag(head.parentElement, y) }, HOLD_MS) }
}, { passive: true })
$('exercises').addEventListener('touchmove', e => {
  const y = e.touches[0].clientY
  if (hold && Math.abs(y - hold.y) > HOLD_SLOP) cancelHold()
  if (!drag) return
  e.preventDefault() // 끄는 동안 화면이 스크롤되지 않게 한다.
  drag = { ...drag, y }
}, { passive: false })
for (const type of ['touchend', 'touchcancel']) {
  $('exercises').addEventListener(type, e => {
    cancelHold()
    if (!drag) return
    e.preventDefault() // 손을 뗄 때 이름이 눌려 기록 변화가 열리지 않게 한다.
    endDrag()
  })
}

// ── 종목별 변화 ──
const CHART = { width: 320, height: 130, left: 16, right: 304, top: 28, bottom: 100 }
const MAX_DOTS = 20

function lineChart(days, field, part) {
  const { width, height, left, right, top, bottom } = CHART
  const values = days.map(d => d[field])
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const [first, last] = [days[0], days.at(-1)].map(d => Date.parse(d.date))
  const points = days.map(d => [
    first === last ? width / 2 : left + (Date.parse(d.date) - first) / (last - first) * (right - left),
    high === low ? (top + bottom) / 2 : bottom - (d[field] - low) / (high - low) * (bottom - top),
  ])
  const ends = [...new Set([0, days.length - 1])]
  const anchor = i => (days.length === 1 ? 'middle' : i ? 'end' : 'start')
  const at = i => (days.length === 1 ? width / 2 : i ? width - 4 : 4)
  const dots = points.filter((_, i) => days.length <= MAX_DOTS || ends.includes(i)).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4"/>`).join('')
  const labels = ends.map(i => `<text class="value" x="${at(i)}" y="${points[i][1] - 10}" text-anchor="${anchor(i)}">${values[i].toLocaleString('ko-KR')}</text>
    <text x="${at(i)}" y="${height - 6}" text-anchor="${anchor(i)}">${korean(days[i].date)}</text>`).join('')
  return `<svg class="trend p${PARTS.indexOf(part)}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><path class="base" d="M4 110H${width - 4}"/><polyline points="${points.join(' ')}"/>${dots}${labels}</svg>`
}

function openProgress({ name, part }) {
  const { field, days } = progress(state.workouts, { name, part })
  const { label, unit } = FIELDS[field]
  const text = n => `${n.toLocaleString('ko-KR')}${unit}`
  const values = days.map(d => d[field])
  const change = Math.round((values.at(-1) - values[0]) * 100) / 100
  const compare = days.length === 1 ? '기록이 더 쌓이면 변화가 보여요'
    : `${change ? `첫 기록보다 ${change > 0 ? '+' : '−'}${text(Math.abs(change))}` : '첫 기록과 같아요'} · 최고 ${text(Math.max(...values))}`
  const year = date => (date.slice(0, 4) === today().slice(0, 4) ? '' : `${date.slice(0, 4)}년 `)
  $('progressTitle').textContent = name
  $('progressBody').innerHTML = `<span class="muted">최근 ${label}</span><strong class="hero">${text(values.at(-1))}</strong><span class="muted">${compare}</span>
    ${lineChart(days, field, part)}
    <ul class="group">${[...days].reverse().map(d => `<li class="line"><span>${year(d.date)}${korean(d.date)}</span><b>${load(d, part)}</b></li>`).join('')}</ul>`
  $('progress').showModal()
  $('progress').scrollTop = 0
}

function openExerciseList() {
  $('exerciseItems').innerHTML = doneExercises(state.workouts).map(e =>
    `<li><button type="button" class="line" data-name="${esc(e.name)}" data-part="${e.part}">${dot(e.part)}<span>${esc(e.name)}</span></button></li>`).join('')
  $('exerciseList').showModal()
  $('exerciseList').scrollTop = 0
}

// ── 루틴 ──
function openRoutine(id) {
  openRoutineId = id
  const routine = state.routines.find(r => r.id === id)
  $('routineTitle').textContent = routine.name
  $('routineItems').innerHTML = routine.exercises.map(e => `<li class="line">${dot(e.part)}<span>${esc(e.name)}</span><b>${isCardio(e.part) ? `${e.sets.reduce((sum, s) => sum + s.minutes, 0)}분` : `${e.sets.length}세트`}</b></li>`).join('')
  $('routineDialog').showModal()
}

function startRoutine() {
  if (state.active) return alert('진행 중인 운동이 있어요. 먼저 마치거나 취소해 주세요.')
  $('routineDialog').close()
  begin(fromRoutine(state.routines.find(r => r.id === openRoutineId), state.workouts))
}

// ── 설정 ──
function renderDay() {
  const active = state.active && finish(state.active)
  const text = dayText([...state.workouts, ...(active ? [active] : [])], $('dayDate').value)
  const ongoing = active?.date === $('dayDate').value ? '\n\n(아직 운동 중이며, 지금까지 완료한 세트만 적었습니다.)' : ''
  $('dayText').textContent = text ? text + ongoing : '이 날에는 완료한 운동이 없어요'
  $('copyDay').textContent = '복사하기'
  $('copyDay').disabled = $('shareDay').disabled = !text
}

function openSettings() {
  $('dayDate').value = $('dayDate').max = today()
  $('shareDay').hidden = !navigator.share
  renderDay()
  $('settings').showModal()
  $('settings').scrollTop = 0
}

async function copyDay() {
  try {
    await navigator.clipboard.writeText($('dayText').textContent)
    $('copyDay').textContent = '복사했어요'
  } catch {
    alert('복사하지 못했어요. 위의 글을 길게 눌러 직접 복사해 주세요.')
  }
}

async function shareDay() {
  try {
    await navigator.share({ text: $('dayText').textContent })
  } catch (error) {
    if (error.name !== 'AbortError') alert('공유하지 못했어요. ‘복사하기’를 이용해 주세요.')
  }
}

$('openSettings').onclick = openSettings
$('dayDate').onchange = renderDay
$('copyDay').onclick = copyDay
$('shareDay').onclick = shareDay
$('settings').onclose = () => slideBack('body > :is(header, main, .bar)')
$('prev').onclick = () => { week = addDays(week, -7); renderHome() }
$('next').onclick = () => { week = addDays(week, 7); renderHome() }
$('start').onclick = () => (state.active ? openSession(null) : begin([]))
$('history').onclick = e => {
  if (e.target.closest('[data-list]')) return openExerciseList()
  const row = e.target.closest('[data-id]')
  if (row) openSession(row.dataset.id)
}
$('routines').onclick = e => {
  const row = e.target.closest('[data-id]')
  if (row) openRoutine(row.dataset.id)
}
$('exercises').onclick = e => {
  if (e.target.matches('input')) return tapCell(e.target)
  if (e.target.closest('label')) return // 라벨을 누르면 입력칸의 click이 이어서 온다.
  const button = e.target.closest('[data-act]')
  if (!button) return showQuick(null)
  if (button.dataset.act === 'step') return quickStep(Number(button.dataset.by))
  if (button.dataset.act === 'check') return toggleSet(button)
  if (button.dataset.act === 'progress') return openProgress(current().exercises[button.dataset.i])
  changeExercise(button.dataset)
}
$('exercises').oninput = e => editField(e.target)
// 잘못 입력한 채 칸을 벗어나면 저장된 값으로 되돌린다.
$('exercises').addEventListener('focusout', ({ target }) => {
  if (target.getAttribute('aria-invalid') !== 'true') return
  const { i, n, field } = target.dataset
  target.value = current().exercises[i].sets[n][field] || ''
  target.setAttribute('aria-invalid', false)
})
$('date').onchange = e => {
  // 다음 주로는 넘어갈 수 없으므로 미래 날짜로 옮기면 기록이 보이지 않게 된다.
  if (e.target.value > today()) alert('오늘까지의 날짜만 고를 수 있어요.')
  else if (e.target.value) saveCurrent({ ...current(), date: e.target.value })
  renderSession()
}
// 페이지를 닫으면 이전 화면이 왼쪽에서 돌아온다.
function slideBack(selector) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const el of document.querySelectorAll(selector)) {
    el.animate({ transform: ['translateX(-30%)', 'none'], opacity: [0, 1] }, { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  }
}
$('session').onclose = () => { openId = null; renderHome(); slideBack('body > :is(header, main, .bar)') }
$('picker').onclose = () => slideBack('#session > *')
$('finish').onclick = finishActive
$('discard').onclick = discard
$('saveRoutine').onclick = saveRoutine
$('addExercise').onclick = openPicker
$('exerciseItems').onclick = e => {
  const row = e.target.closest('[data-name]')
  if (row) openProgress(row.dataset)
}
$('parts').onchange = e => { part = e.target.value; renderPicker() }
$('choices').onclick = e => {
  const row = e.target.closest('[data-name]')
  if (row) pick(row.dataset.name)
}
$('customForm').onsubmit = e => {
  e.preventDefault()
  const name = e.target.elements.name.value.trim()
  if (name) pick(name)
}
$('startRoutine').onclick = startRoutine
$('removeRoutine').onclick = () => {
  if (!confirm('이 루틴을 삭제할까요? 운동 기록은 그대로 남아요.')) return
  if (!save({ ...state, routines: state.routines.filter(r => r.id !== openRoutineId) })) return
  $('routineDialog').close()
  renderHome()
}
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close()
// iOS Safari는 viewport의 확대 금지를 무시하므로 두 손가락 제스처도 막는다.
document.addEventListener('gesturestart', e => e.preventDefault())
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('session').open) renderHome() })

renderHome()
navigator.serviceWorker?.register('sw.js')
