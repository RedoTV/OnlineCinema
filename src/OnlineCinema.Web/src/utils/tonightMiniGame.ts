export interface CinemaBlitzQuestion {
  clue: string;
  options: [string, string, string];
  answerIndex: number;
  hint: string;
}

export const CINEMA_BLITZ_QUESTIONS: readonly CinemaBlitzQuestion[] = [
  {
    clue: 'Герой побеждает любого монстра одним ударом и мечтает хотя бы о равном сопернике.',
    options: ['Ванпанчмен', 'Клинок, рассекающий демонов', 'Человек-бензопила'],
    answerIndex: 0,
    hint: 'Сатира на супергероику про Сайтаму',
  },
  {
    clue: 'Вор проникает в чужие сны, чтобы внедрить идею наследнику корпорации на пяти уровнях реальности.',
    options: ['Матрица', 'Начало', 'Интерстеллар'],
    answerIndex: 1,
    hint: 'Режиссёр Кристофер Нолан, 2010',
  },
  {
    clue: 'Во время операции над бродячим псом профессор пересаживает ему человеческий гипофиз.',
    options: ['Мастер и Маргарита', 'Собачье сердце', 'Двенадцать стульев'],
    answerIndex: 1,
    hint: 'Классика по повести Булгакова',
  },
  {
    clue: 'Два иллюзиониста-соперника в Лондоне XIX века доводят гонку трюков до смертельной одержимости.',
    options: ['Иллюзионист', 'Престиж', 'Остров проклятых'],
    answerIndex: 1,
    hint: 'Роберт Энджер против Альфреда Бордена',
  },
  {
    clue: 'Пенсионер случайно переносит управдома Буншу в XVI век, а самого Ивана Грозного — в хрущёвку.',
    options: ['Бриллиантовая рука', 'Операция «Ы»', 'Иван Васильевич меняет профессию'],
    answerIndex: 2,
    hint: 'Комедия Леонида Гайдая, 1973',
  },
  {
    clue: 'Узник двадцать лет пробивает тоннель маленьким геологическим молотком под плакатом на стене.',
    options: ['Зелёная миля', 'Побег из Шоушенка', 'Остров проклятых'],
    answerIndex: 1,
    hint: 'Энди Дюфрейн и Ред',
  },
  {
    clue: 'Школьник на стадионе получает 30 секунд на прощание и садится в DeLorean доктора Брауна.',
    options: ['Эффект бабочки', 'Назад в будущее', 'Донни Дарко'],
    answerIndex: 1,
    hint: '1985 год и скорость 88 миль в час',
  },
  {
    clue: 'Версии героя из разных измерений объединяются, когда коллайдер Кингпина рвёт ткань вселенных.',
    options: ['Мстители: Финал', 'Человек-паук: Через вселенные', 'Стражи Галактики'],
    answerIndex: 1,
    hint: 'Майлз Моралес и Питер Б. Паркер',
  },
  {
    clue: 'Сотрудник отдела корпоративных разделений не помнит на работе свою жизнь за порогом лифта.',
    options: ['Мир Дикого Запада', 'Разделение', 'Чёрное зеркало'],
    answerIndex: 1,
    hint: 'Офис Lumon Industries',
  },
  {
    clue: 'Травница при императорском дворе раскрывает тайны ядов и заговоров во внутреннем дворце.',
    options: ['Монолог фармацевта', 'Магическая битва', 'Стальной алхимик'],
    answerIndex: 0,
    hint: 'Девушка по имени Маомао',
  },
  {
    clue: 'Офисный клерк встречает харизматичного продавца мыла и основывает с ним подпольный клуб.',
    options: ['Американский психопат', 'Бойцовский клуб', 'Семь'],
    answerIndex: 1,
    hint: 'Первое правило клуба…',
  },
  {
    clue: 'Брат и сестра проводят лето в орегонской хижине чудес и находят загадочный дневник №3.',
    options: ['Время приключений', 'Гравити Фолз', 'Рик и Морти'],
    answerIndex: 1,
    hint: 'Диппер, Мэйбл и дядя Стэн',
  },
  {
    clue: 'Британский аристократ решает продать марихуановую империю в Лондоне, что запускает цепочку интриг.',
    options: ['Большой куш', 'Джентльмены', 'Карты, деньги, два ствола'],
    answerIndex: 1,
    hint: 'Микки Пирсон и режиссёр Гай Ричи',
  },
  {
    clue: 'Осуждённый Джон Коффи обладает даром исцелять прикосновением на блоке смертников «Холодной горы».',
    options: ['Побег из Шоушенка', 'Зелёная миля', 'Список Шиндлера'],
    answerIndex: 1,
    hint: 'Экранизация Стивена Кинга, 1999',
  },
];

export function shuffleQuestions(items: readonly CinemaBlitzQuestion[]): CinemaBlitzQuestion[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export type FrameCatchVerdict = 'perfect' | 'good' | 'miss';

export function evaluateFrameCatch(
  positionPercent: number,
  targetCenter = 50,
): { verdict: FrameCatchVerdict; points: number; label: string } {
  const distance = Math.abs(positionPercent - targetCenter);
  if (distance <= 8) {
    return { verdict: 'perfect', points: 100, label: 'Идеальный дубль! +100' };
  }
  if (distance <= 17) {
    return { verdict: 'good', points: 50, label: 'Хороший кадр +50' };
  }
  return { verdict: 'miss', points: 0, label: 'Не в фокусе' };
}

export function normalizePlayerNames(names?: readonly string[]): string[] {
  if (!names || names.length === 0) return ['Игрок'];
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < names.length && cleaned.length < 5; i++) {
    const label = names[i]?.trim() || `Игрок ${i + 1}`;
    const key = label.toLowerCase();
    const unique = seen.has(key) ? `${label} (${i + 1})` : label;
    seen.add(unique.toLowerCase());
    cleaned.push(unique);
  }
  return cleaned.length > 0 ? cleaned : ['Игрок'];
}

export function getCoopGoal(teamScore: number): {
  currentTarget: number;
  level: number;
  progressPct: number;
} {
  const step = 300;
  const safeScore = Math.max(0, teamScore);
  const level = Math.floor(safeScore / step) + 1;
  const currentTarget = level * step;
  const prevFloor = (level - 1) * step;
  const progressPct = Math.min(100, Math.round(((safeScore - prevFloor) / step) * 100));
  return { currentTarget, level, progressPct };
}
