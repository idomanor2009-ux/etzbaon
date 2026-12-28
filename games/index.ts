import type { Game } from './types.ts'
import { snake } from './01-snake.ts'
import { skate } from './02-skate.ts'
import { tanks } from './03-tanks.ts'
import { fishing } from './04-fish.ts'
import { football } from './05-football.ts'
import { sumo } from './06-sumo.ts'
import { gravity } from './07-gravity.ts'
import { rally } from './08-rally.ts'
import { formula } from './09-formula.ts'
import { slingshot } from './10-slingshot.ts'
import { frog } from './11-frog.ts'
import { stopClock } from './12-clock.ts'
import { pairs } from './13-pairs.ts'
import { monster } from './14-monster.ts'
import { golf } from './15-golf.ts'
import { space } from './16-space.ts'
import { obstacles } from './17-obstacles.ts'
import { flappy } from './18-flappy.ts'
import { croc } from './19-croc.ts'
import { reaction } from './28-reaction.ts'

/** Only games that work. A game that is not here does not exist for the players. */
export const GAMES: Game[] = [
  snake, skate, tanks, fishing, football, sumo, gravity, rally, formula, slingshot,
  frog, stopClock, pairs, monster, golf, space, obstacles, flappy, croc, reaction,
]
export const READY_IDS = GAMES.map(g => g.id)
export const gameById = (id: number) => GAMES.find(g => g.id === id)!
