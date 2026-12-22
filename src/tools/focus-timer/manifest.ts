import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'focus-timer',
  number: 64,
  name: 'Focus timer',
  category: 'everyday',
  description: 'Pomodoro and stopwatch, with a small window that stays on top.',
  keywords: ['pomodoro', 'stopwatch', 'countdown', 'study', 'timer', 'alarm'],
  accepts: { extensions: [] },
  icon: 'M12 6a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z M12 13.5V9 M9.5 2.5h5 M12 2.5V6 M18 6.5l1.5 1.5'
})
