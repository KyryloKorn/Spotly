import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sql } from './local.ts'

test('the demo venue has 12 tables, 14 desks and a meeting room', () => {
  assert.equal(
    sql(`select string_agg(type || ' ' || count, ', ' order by type)
      from (select type, count(*) from public.spots group by type) as t`),
    'table 12, workspace 14, room 1',
  )
})

test('places stay inside the map and do not cover each other', () => {
  assert.equal(sql(`
    select count(*) from public.spots s join public.zones z on z.id = s.zone_id
    where s.x + s.width > z.map_width or s.y + s.height > z.map_height
  `), '0')
  assert.equal(sql(`
    select count(*) from public.spots a join public.spots b on a.id < b.id and a.zone_id = b.zone_id
    where box(point(a.x, a.y), point(a.x + a.width, a.y + a.height))
      && box(point(b.x, b.y), point(b.x + b.width, b.y + b.height))
  `), '0')
})
