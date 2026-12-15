# SAMGAU · HR-аналитика

Демо-платформа HR-аналитики вымышленной авиакомпании SAMGAU. **Все данные синтетические.**
React + Vite + TypeScript + Tailwind + shadcn/ui, Cloudflare Workers (через `cf`) и база Cloudflare D1.

Проект собирается по шагам; этот файл дополняется вместе с кодом.

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run dev` | сайт и API локально |
| `npm run build` | сборка и проверка типов |
| `npm run lint` | линтер |
| `npm run preview` | собрать и открыть собранную версию |

## Старый macOS

Локальный рантайм Cloudflare (workerd) требует macOS 13.5+. На более старой системе `npm run dev`
запускает Worker прямо в Node (см. `vite.config.ts`), а `npm run preview` работает без `/api`.
Сборка и публикация от этого не зависят.

## Публикация

Каждый пуш в `main` публикуется на Cloudflare автоматически (Workers Builds).
