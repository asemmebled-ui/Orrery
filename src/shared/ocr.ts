/** A word on a picture: the top left corner of its box, its size, and how far the box is turned clockwise. */
export interface Word { text: string; sure: number; x: number; y: number; w: number; h: number; angle: number }
export interface Line { words: Word[]; /** Letter size, and how far the foot of the letters is below the top of each box. */ size: number }
export interface Reading { text: string; /** 0 to 100. */ sure: number; lines: Line[]; width: number; height: number }
