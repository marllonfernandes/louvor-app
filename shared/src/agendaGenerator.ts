import { EventType, WorshipEvent } from './types.js';

export function generateEventsForMonth(
  year: number,
  month: number,
  existingEvents: WorshipEvent[]
): Array<Omit<WorshipEvent, 'id'>> {
  const generated: Array<Omit<WorshipEvent, 'id'>> = [];
  const daysInMonth = new Date(year, month, 0).getDate();

  let saturdayCount = 0;
  let sundayCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(year, month - 1, day);
    const dayOfWeek = dateObj.getDay();
    const dateString = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    let title = '';
    let type: EventType = 'outro';
    let time = '';

    if (dayOfWeek === 0) {
      sundayCount++;
      if (sundayCount === 1) {
        title = 'Santa Ceia';
        type = 'ceia';
        time = '08:30';
      } else {
        title = 'Culto com a Família';
        type = 'culto';
        time = '18:30';
      }
    } else if (dayOfWeek === 2) {
      title = 'Culto de Oração';
      type = 'culto';
      time = '20:00';
    } else if (dayOfWeek === 4) {
      title = 'Culto de Ensinamento';
      type = 'culto';
      time = '20:00';
    } else if (dayOfWeek === 5) {
      title = 'Ensaio';
      type = 'ensaio';
      time = '20:00';
    } else if (dayOfWeek === 6) {
      saturdayCount++;
      if (saturdayCount !== 2) {
        title = 'Culto Departamento';
        type = 'jovens';
        time = '19:30';
      }
    }

    if (!title) continue;

    const alreadyExists = existingEvents.some(
      (e) => e.date === dateString && e.title.toLowerCase() === title.toLowerCase()
    );
    if (!alreadyExists) {
      generated.push({
        title,
        type,
        date: dateString,
        time,
        location: 'Templo Principal',
        confirmed: {},
        songIds: [],
        songItems: [],
        createdAt: Date.now(),
      });
    }
  }

  return generated;
}
