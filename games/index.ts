import type { Game } from './types.ts'
import { snake } from './01-snake.ts'
import { sumo } from './06-sumo.ts'
import { reaction } from './28-reaction.ts'

/** Only games that work. A game that is not here does not exist for the players. */
export const GAMES: Game[] = [snake, sumo, reaction]
export const READY_IDS = GAMES.map(g => g.id)
export const gameById = (id: number) => GAMES.find(g => g.id === id)!
