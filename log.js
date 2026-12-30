import { PARTS, isCardio, partOf } from './exercises.js'

const EMPTY = { workouts: [], routines: [], active: null }
const MAX_VALUE = 9999

/** 저장된 값을 현재 구조로 바꾼다. 첫 버전은 {date, name, weight, reps, sets} 배열이었다. */
export function migrate(saved) {
  if (saved === null) return EMPTY
  if (Array.isArray(saved)) {
    const dates = [...new Set(saved.map(e => e.date))]
    const workouts = dates.map(date => ({
      id: saved.find(e => e.date === date).id, date, start: null,
      exercises: saved.filter(e => e.date === date).map(e => ({
        name: e.name, part: partOf(e.name), sets: Array.from({ length: e.sets }, () => ({ weight: e.weight, reps: e.reps, done: true })),
      })),
    }))
    return { ...EMPTY, workouts }
  }
  if (!Array.isArray(saved.workouts) || !Array.isArray(saved.routines)) throw new Error('알 수 없는 저장 형식')
  return { ...EMPTY, ...saved }
}

/** 세트의 입력칸. steps는 빠른 버튼으로 더하고 빼는 양이다. */
export const FIELDS = {
  weight: { label: '무게', unit: 'kg', min: 0, steps: [2.5, 5, 10] },
  reps: { label: '횟수', unit: '회', min: 1, steps: [1, 5, 10], integer: true },
  minutes: { label: '시간', unit: '분', min: 1, steps: [1, 5, 10], integer: true },
  km: { label: '거리', unit: 'km', min: 0, steps: [0.1, 0.5, 1] },
}
export const fieldsOf = part => (isCardio(part) ? ['minutes', 'km'] : ['weight', 'reps'])

/** 입력칸 값을 숫자로 바꾼다. 쓸 수 없는 값이면 null. 무게와 거리는 비우면 0이다. */
export function parseValue(field, raw) {
  const n = Number(raw)
  const { min, integer } = FIELDS[field]
  return Number.isFinite(n) && n >= min && n <= MAX_VALUE && (!integer || Number.isInteger(n)) ? n : null
}

const round = n => Math.round(n * 100) / 100
/** 빠른 버튼으로 더하거나 뺀 값. 최솟값에서 멈추고 소수 오차를 없앤다. */
export const stepValue = (field, value, by) => Math.max(FIELDS[field].min, round(value + by))

export const strength = exercises => exercises.filter(e => !isCardio(e.part))
const doneSets = exercises => exercises.flatMap(e => e.sets.filter(s => s.done))
export const setCount = exercises => doneSets(strength(exercises)).length
export const volume = exercises => doneSets(strength(exercises)).reduce((sum, s) => sum + s.weight * s.reps, 0)
export const cardio = exercises => doneSets(exercises.filter(e => isCardio(e.part)))
  .reduce((sum, s) => ({ minutes: sum.minutes + s.minutes, km: round(sum.km + s.km) }), { minutes: 0, km: 0 })

export const newestFirst = workouts => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? 0) - (a.start ?? 0))

/** 이름이 같아도 유산소와 근력은 다른 종목이다. */
const sameExercise = (a, b) => a.name === b.name && isCardio(a.part) === isCardio(b.part)

/** 이 종목을 가장 최근에 했을 때의 세트들. 없으면 undefined. */
export const lastSets = (workouts, exercise) =>
  newestFirst(workouts).flatMap(w => w.exercises).find(e => sameExercise(e, exercise))?.sets

export function topSet(sets, part) {
  const [first, second] = fieldsOf(part)
  return sets.reduce((best, s) => (s[first] > best[first] || (s[first] === best[first] && s[second] > best[second]) ? s : best))
}

/** 해 본 종목 목록. 최근에 한 순서다. */
export const doneExercises = workouts => newestFirst(workouts).flatMap(w => w.exercises)
  .filter((e, i, all) => all.findIndex(x => sameExercise(x, e)) === i).map(({ name, part }) => ({ name, part }))

/** 날짜별 기록 변화(오래된 순). 근력은 그날 최고 세트, 유산소는 그날 합계를 쓴다. */
export function progress(workouts, exercise) {
  const own = [...newestFirst(workouts)].reverse()
    .map(w => ({ date: w.date, exercises: w.exercises.filter(e => sameExercise(e, exercise)) })).filter(w => w.exercises.length)
  const days = [...new Set(own.map(w => w.date))].map(date => {
    const exercises = own.filter(w => w.date === date).flatMap(w => w.exercises)
    return { date, ...(isCardio(exercise.part) ? cardio(exercises) : topSet(exercises.flatMap(e => e.sets), exercise.part)) }
  })
  const field = isCardio(exercise.part) ? 'minutes' : days.some(d => d.weight) ? 'weight' : 'reps'
  return { field, days }
}

export const kg = n => `${n.toLocaleString('ko-KR')}kg`
export const cardioText = ({ minutes, km }) => `${minutes.toLocaleString('ko-KR')}분${km ? ` · ${km.toLocaleString('ko-KR')}km` : ''}`
export const load = (s, part) => (isCardio(part) ? cardioText(s) : `${s.weight ? kg(s.weight) : '맨몸'} × ${s.reps}회`)
export const weekday = date => '일월화수목금토'[new Date(date).getUTCDay()]

/** 그날 완료한 운동을 AI가 읽기 좋은 마크다운으로 만든다. 종목마다 지난번 기록을 붙인다. 기록이 없으면 빈 문자열. */
export function dayText(workouts, date) {
  const exercises = workouts.filter(w => w.date === date).flatMap(w => w.exercises)
  if (!exercises.length) return ''
  const earlier = newestFirst(workouts.filter(w => w.date < date))
  const list = e => e.sets.map(s => load(s, e.part)).join(', ')
  const lines = exercises.flatMap(e => {
    const last = earlier.find(w => w.exercises.some(x => sameExercise(x, e)))
    const before = last ? `${last.date}: ${list(last.exercises.find(x => sameExercise(x, e)))}` : '없음'
    return ['', `## ${e.name} (${e.part})`, `- 이날 ${e.sets.length}세트: ${list(e)}`, `- 지난번 ${before}`]
  })
  const aerobic = cardio(exercises)
  return [
    `# ${date} (${weekday(date)}) 운동 기록`, ...lines, '', '## 합계',
    ...(setCount(exercises) ? [`- 근력: ${setCount(exercises)}세트, 볼륨 ${kg(volume(exercises))} (무게 × 횟수의 합, 맨몸은 0kg)`] : []),
    ...(aerobic.minutes ? [`- 유산소: ${cardioText(aerobic)}`] : []),
  ].join('\n')
}

const undone = s => ({ ...s, done: false })

/** 종목을 새로 추가한다. 지난번에 했다면 그때 세트를 그대로 가져온다. */
export function newExercise(name, part, workouts) {
  const fresh = isCardio(part) ? [{ minutes: 30, km: 0 }] : Array(3).fill({ weight: 0, reps: 10 })
  const sets = lastSets(workouts, { name, part }) ?? fresh
  return { name, part, sets: sets.map(undone) }
}

/** 루틴의 세트 수는 지키고, 무게와 횟수는 지난 기록으로 채운다. */
export const fromRoutine = (routine, workouts) => routine.exercises.map(e => {
  const last = lastSets(workouts, e)
  return { ...e, sets: e.sets.map((s, i) => undone(last?.[Math.min(i, last.length - 1)] ?? s)) }
})

/** 완료한 세트만 남겨 운동을 마친다. 완료한 세트가 없으면 null. */
export function finish({ id, date, start, exercises }) {
  const kept = exercises.map(e => ({ ...e, sets: e.sets.filter(s => s.done) })).filter(e => e.sets.length)
  return kept.length ? { id, date, start, exercises: kept } : null
}

export const addDays = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10)
/** 그 주 월요일 */
export const weekStart = date => addDays(date, -((new Date(date).getUTCDay() + 6) % 7))

/** 월요일부터 7일의 부위별 볼륨과 주간 합계 */
export function weekReport(workouts, monday) {
  const byPart = exercises => PARTS.map(part => {
    const own = exercises.filter(e => e.part === part)
    return { part, volume: volume(own), sets: setCount(own) }
  })
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    const exercises = workouts.filter(w => w.date === date).flatMap(w => w.exercises)
    return { date, exercises, volume: volume(exercises), parts: byPart(exercises) }
  })
  const all = days.flatMap(d => d.exercises)
  return { days, volume: volume(all), cardio: cardio(all), sets: setCount(all), parts: byPart(all).filter(p => p.sets) }
}
