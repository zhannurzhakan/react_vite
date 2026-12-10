export const categories = ['Шары', 'Фигурки', 'Верхушки', 'Гирлянды', 'Наборы'] as const

export type Category = (typeof categories)[number]

export type Shape =
  | 'ball'
  | 'stripes'
  | 'dots'
  | 'snowflake'
  | 'star'
  | 'bell'
  | 'cone'
  | 'snowman'
  | 'cane'
  | 'house'
  | 'garland'
  | 'set'

export interface Product {
  id: string
  name: string
  category: Category
  /** Цена в тенге */
  price: number
  description: string
  material: string
  size: string
  badge?: 'Хит' | 'Новинка'
  art: { shape: Shape; main: string; accent: string; background: string }
}

export const products: Product[] = [
  {
    id: 'ruby-ball',
    name: 'Шар «Рубиновый вечер»',
    category: 'Шары',
    price: 1900,
    description: 'Глянцевый стеклянный шар глубокого красного цвета с золотистым креплением.',
    material: 'Стекло',
    size: '8 см',
    badge: 'Хит',
    art: { shape: 'ball', main: '#b3243b', accent: '#f2c14e', background: '#f9e5e2' },
  },
  {
    id: 'forest-stripes',
    name: 'Шар «Лесная лента»',
    category: 'Шары',
    price: 2200,
    description: 'Изумрудный шар с нарисованными вручную золотыми полосами.',
    material: 'Стекло, роспись',
    size: '8 см',
    art: { shape: 'stripes', main: '#1f6f50', accent: '#f2c14e', background: '#e2efe6' },
  },
  {
    id: 'confetti-ball',
    name: 'Шар «Конфетти»',
    category: 'Шары',
    price: 1700,
    description: 'Матовый синий шар в белую крапинку. Не бьётся, подходит для дома с детьми.',
    material: 'Пластик',
    size: '7 см',
    art: { shape: 'dots', main: '#2f5d9f', accent: '#ffffff', background: '#e4ecf7' },
  },
  {
    id: 'first-snow',
    name: 'Шар «Первый снег»',
    category: 'Шары',
    price: 2500,
    description: 'Серебристо-голубой шар с крупной снежинкой.',
    material: 'Стекло, глиттер',
    size: '10 см',
    badge: 'Новинка',
    art: { shape: 'snowflake', main: '#7fa7c4', accent: '#ffffff', background: '#eaf1f6' },
  },
  {
    id: 'golden-bell',
    name: 'Колокольчик «Динь-дон»',
    category: 'Фигурки',
    price: 1400,
    description: 'Золотистый колокольчик с красным бантом. Тихо звенит, когда задеваешь ветку.',
    material: 'Металл',
    size: '6 см',
    art: { shape: 'bell', main: '#d99a1e', accent: '#b3243b', background: '#fbf0d6' },
  },
  {
    id: 'cedar-cone',
    name: 'Шишка «Таёжная»',
    category: 'Фигурки',
    price: 1200,
    description: 'Шишка с лёгким инеем на чешуйках.',
    material: 'Стекло',
    size: '9 см',
    art: { shape: 'cone', main: '#8a5a36', accent: '#f4ead8', background: '#f1e8dc' },
  },
  {
    id: 'snowman',
    name: 'Снеговик Тимоша',
    category: 'Фигурки',
    price: 2800,
    description: 'Весёлый снеговик в шарфе и шляпе.',
    material: 'Фарфор',
    size: '10 см',
    badge: 'Хит',
    art: { shape: 'snowman', main: '#ffffff', accent: '#c4364c', background: '#dfeaf2' },
  },
  {
    id: 'candy-cane',
    name: 'Карамельная трость, 6 шт.',
    category: 'Фигурки',
    price: 2100,
    description: 'Шесть красно-белых тростей, которые вешаются на ветки без ниток.',
    material: 'Пластик',
    size: '12 см',
    art: { shape: 'cane', main: '#c4364c', accent: '#ffffff', background: '#f9e5e2' },
  },
  {
    id: 'gingerbread-house',
    name: 'Пряничный домик',
    category: 'Фигурки',
    price: 3200,
    description: 'Домик с заснеженной крышей и светящимся на вид окошком.',
    material: 'Керамика',
    size: '9 см',
    badge: 'Новинка',
    art: { shape: 'house', main: '#a9662f', accent: '#ffffff', background: '#f6e9d9' },
  },
  {
    id: 'star-top',
    name: 'Верхушка «Полярная звезда»',
    category: 'Верхушки',
    price: 4500,
    description: 'Золотая звезда на пружинном креплении для макушки ёлки.',
    material: 'Металл, глиттер',
    size: '22 см',
    art: { shape: 'star', main: '#e7ac2b', accent: '#fff3c4', background: '#1f3d34' },
  },
  {
    id: 'warm-lights',
    name: 'Гирлянда «Тёплые огни»',
    category: 'Гирлянды',
    price: 5900,
    description: 'Десять метров тёплых огоньков с восемью режимами свечения.',
    material: 'LED, медный провод',
    size: '10 м',
    badge: 'Хит',
    art: { shape: 'garland', main: '#f5b82e', accent: '#e8554e', background: '#233a52' },
  },
  {
    id: 'family-set',
    name: 'Набор «Семейная ёлка», 24 шт.',
    category: 'Наборы',
    price: 12900,
    description: 'Двадцать четыре шара трёх цветов в подарочной коробке.',
    material: 'Пластик',
    size: '6–8 см',
    art: { shape: 'set', main: '#b3243b', accent: '#1f6f50', background: '#f3e9d2' },
  },
]

export function findProduct(id: string): Product | undefined {
  return products.find((product) => product.id === id)
}
