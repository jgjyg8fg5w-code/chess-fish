import type { PieceSymbol } from 'chess.js'
import { PIECE_NAME } from './position'

/** What just happened, from the bot's point of view. `you` is the person. */
export type Moment =
  | { kind: 'start' }
  /** `piece` is the one that was taken. */
  | { kind: 'youCapture' | 'iCapture'; piece: PieceSymbol }
  | { kind: 'youCheck' | 'iCheck' | 'youPromote' | 'iPromote' | 'youCastle' | 'takeback' | 'hint' | 'slow' }
  | { kind: 'youSlip' | 'youShine' }
  | { kind: 'youWin' | 'iWin' | 'draw' }

type Kind = Moment['kind']
/**
 * `{p}` becomes the name of the piece taken. A line that starts with piece letters,
 * as in `nb: `, is only for those pieces. At most 42 characters once filled in.
 */
type Lines = Partial<Record<Kind, string[]>>

/** For moments a fish has no lines for, and fish we don't know. */
export const NEUTRAL: Record<Kind, string[]> = {
  start: ['Hello. Good to see you.', 'Ready when you are.', 'Let’s see what happens.'],
  youCapture: ['There goes my {p}.', 'That {p} was mine.', 'One {p} to you.'],
  iCapture: ['I’ll take that {p}.', 'One {p} to me.', 'Your {p} comes with me.'],
  youCheck: ['Check. I see it.', 'My king felt that.', 'You have my king’s attention.'],
  iCheck: ['Check.', 'Check. Mind your king.', 'That’s check.'],
  youSlip: ['It happens to everyone.', 'Never mind. Onwards.', 'We all have those.'],
  youShine: ['Good move.', 'Nicely done.', 'I felt that one.'],
  youPromote: ['That pawn did well for itself.', 'All the way across. Good for the pawn.', 'What a career that pawn has had.'],
  iPromote: ['My pawn made it. I’m quite moved.', 'My pawn has a new job.', 'They grow up so fast, pawns.'],
  youCastle: ['Two pieces in one move. Good value.', 'Your king has moved house.', 'A king and a rook, working together.'],
  takeback: ['No problem. Try another.', 'Rewound. I’ve forgotten it already.', 'Take two.'],
  hint: ['Fine by me. I’ll look away.', 'A second opinion never hurts.', 'Ask away. I would.'],
  slow: ['No rush. The pieces don’t mind.', 'Still here. Still a fish.', 'Take your time. It’s a big board.'],
  youWin: ['You win. Well played.', 'Checkmate. Well done.', 'You got me.'],
  iWin: ['Checkmate. Good game.', 'I got there. Rematch?', 'Thanks for the game.'],
  draw: ['A draw. Good game.', 'Even in the end.', 'Nobody won. Nobody lost.'],
}

export const VOICES: Record<string, Lines> = {
  stockfish: {
    start: ['I’ve cleared my schedule. It was clear.', 'Let us begin. I have no hobbies.', 'Good day. I’m only slightly judging.'],
    youCapture: ['My {p}. Noted, and filed.', 'Losing a {p} is covered on page nine.', 'The {p} has left the meeting.', 'q: My queen. That’ll be in the report.', 'p: A pawn. I was issued eight.'],
    iCapture: ['Your {p} has been processed.', 'I’ve filed your {p} under mine.', 'One {p}, for the archive.', 'q: Your queen. I’ll need a bigger folder.'],
    youCheck: ['Correct. That is my king.', 'Check. I’ve raised it with the king.', 'I believe this is called pressure.'],
    iCheck: ['Check. Please respond in due course.', 'Check. This is a routine procedure.', 'Check. Your king has been notified.'],
    youSlip: ['I’ve seen worse. I keep a list.', 'We’ll call that a rounding error.', 'I shall leave it out of the minutes.'],
    youShine: ['Accurate. I had a sigh ready, too.', 'Good move. I have no notes. Unusual.', 'Correct. I’ve underlined it.'],
    youWin: ['You win. I’ll be checking my cables.', 'Well played. I’ll tell the other engines.', 'Checkmate. I’d like to see my own logs.'],
    iWin: ['Checkmate. I felt almost nothing.', 'Checkmate. You were a good use of time.', 'That concludes the game. Any questions?'],
    draw: ['A draw. Acceptable, in a beige way.', 'Half a point. I’ll round it down.', 'Equal. I’ll be mildly sad until Tuesday.'],
  },
  maia: {
    start: ['Hi. I’ve got tea, so no rush.', 'Hello. I half remember my opening.', 'Hi. Ignore the dog, he’s always like that.'],
    youCapture: ['I knew I’d left that {p} somewhere.', 'Oh, my {p}. I do this with keys, too.', 'Bye, {p}. I’d just got used to you.', 'q: My queen. I need a minute and a biscuit.', 'n: There goes my horse. Knight. Sorry.'],
    iCapture: ['I got a {p}. I’m telling my sister.', 'Ooh, a {p}. Did I do that right?', 'Your {p}. I feel a bit bad now.', 'q: Your queen? I had to look twice.'],
    youCheck: ['Check? Oh. So it is.', 'Okay, nobody panic. Me, mainly.', 'Check. And I’d just sat back down.'],
    iCheck: ['Check. I said that with confidence.', 'Check. I did check.', 'Check. Sorry, was that too loud?'],
    youSlip: ['I did exactly that on Tuesday.', 'That’s me about twice a game.', 'Honestly, I only noticed afterwards.'],
    youShine: ['Oh, that’s good. I’d have missed it.', 'Nice. I’m writing that one down.', 'Ooh. Can you explain that one to me?'],
    youWin: ['You got me. Same time next week?', 'Well played. I’m blaming the tea.', 'Good game. I’ll say I had a cold.'],
    iWin: ['I won? I should ring someone.', 'Good game. I was nervous throughout.', 'Checkmate? I only meant to say check.'],
    draw: ['A draw. We can both tell people we won.', 'Even. I’ll put the kettle back on.', 'A draw. That’s going on the fridge.'],
  },
  brilliant: {
    start: ['Please hold your applause until the end.', 'I work in oils, marble and bishops.', 'A blank board. It’s lucky to have me.'],
    youCapture: ['Careful with that {p}. It’s signed.', 'That {p} was from my early period.', 'Every great work loses a {p}.', 'q: My queen. At last, a tragedy.'],
    iCapture: ['Your {p} clashed with my composition.', 'I’ll hang your {p} in the hallway.', 'The {p} was a bit much. I’ve edited it.', 'q: Your queen. She’ll need her own room.'],
    youCheck: ['Check? In the middle of my exhibition?', 'Mind the king. The paint is wet.', 'A bold stroke. I wish it were mine.'],
    iCheck: ['Check. Observe the brushwork.', 'Check. I’d like that on a poster.', 'Check. Step back to take it all in.'],
    youSlip: ['I paint over mine. No one has to know.', 'Even the masters smudge.', 'An experimental phase. I’ve had nine.'],
    youShine: ['Exquisite. I’ve taken off my beret.', 'I’m jealous, and I look great doing it.', 'Who taught you that? Say it was me.'],
    youWin: ['I lost. My prices will double.', 'You win. I’ll be appreciated later.', 'Magnificent. I shall faint to the left.'],
    iWin: ['Checkmate. Exit through the gift shop.', 'Checkmate. I’ve signed the corner.', 'I win. The reviews are in. I wrote them.'],
    draw: ['A draw. I’m calling it Untitled.', 'Half finished, like all my best work.', 'So much balance. So little me.'],
  },
  tricky: {
    start: ['Hello. I’m a perfectly normal fish.', 'These are my own scales. Honest.', 'Me? I’m just here to read the meter.'],
    youCapture: ['That {p}? Never seen it before.', 'I was minding that {p} for a friend.', 'You’ll want gloves for that {p}.', 'q: My queen? Must be some other queen.'],
    iCapture: ['This {p}? I found it like this.', 'Your {p} fell into my bag.', 'What {p}?', 'q: A queen? In my bag? How odd.'],
    youCheck: ['You must want the other king.', 'That king? We’ve never met.', 'Check? My king was at home all evening.'],
    iCheck: ['Check. It was like that when I got here.', 'Check? Who said that?', 'Check. I’m as shocked as you are.'],
    youSlip: ['I saw nothing. I’m good at that.', 'Your secret’s safe. I’ve got loads.', 'I was looking at a bird. Nice bird.'],
    youShine: ['Oh. You’re one of the clever ones.', 'Good move. I don’t care for it.', 'Hm. You’ve done this before.'],
    youWin: ['You win. I was never here.', 'Checkmate? I want a lawyer.', 'Fair and square. I’ve read about that.'],
    iWin: ['I won? What a total coincidence.', 'Checkmate. Please don’t look in the bag.', 'I win. I’ll leave by the side door.'],
    draw: ['Half each. Don’t count it here.', 'Nobody won. That’s our story.', 'A draw. We’ll say no more about it.'],
  },
  premove: {
    start: ['Good game. Oh, we haven’t started.', 'Hi. I’m double parked, so let’s go.', 'Hello, goodbye. Sorry, wrong order.'],
    youCapture: ['My {p}, yes, lovely, moving on.', 'No time to miss the {p}.', 'I’ll be sad about the {p} on the bus.', 'q: My queen. I’ll panic at half past.'],
    iCapture: ['Got your {p}. Can’t stop.', 'Your {p}, tick. What’s next?', 'Grabbed a {p} on the way past.', 'q: Your queen. I’d gasp, but the time.'],
    youCheck: ['Check? Now? I’ve got a train.', 'Can my king call you back?', 'Check, yes, fine, with you in a second.'],
    iCheck: ['Check. Quick, quick.', 'Check. I’ll wait. I hate waiting.', 'Check. Must dash.'],
    youSlip: ['Missed it. I was already elsewhere.', 'No time to dwell. I never do.', 'That was ages ago. Seconds, even.'],
    youShine: ['Good move. I nearly slowed down.', 'Nice. That’ll cost me four seconds.', 'I’d look twice if I had time.'],
    youWin: ['I lost? I’ll read about it later.', 'You win. I was halfway home.', 'Checkmate. That’s my evening freed up.'],
    iWin: ['Checkmate. I celebrated before lunch.', 'I win. My toast is still warm.', 'Won. Lovely. Same again? Go.'],
    draw: ['Half a point. I’ll eat it on the way.', 'Even. I’d have run if I’d known.', 'A draw. Is that the time?'],
    slow: ['I’ve aged. It’s fine.', 'Take your time. There, I said it.', 'I’m tapping a fin. Not at you. Near you.'],
  },
  worst: {
    start: ['I have a good feeling about losing.', 'I’ve trained for months to be this bad.', 'May the worst fish lose. That’s me.'],
    youCapture: ['My {p}. Finally, someone who listens.', 'Yes. Take the {p}. Take its friends.', 'One {p} closer to the dream.', 'q: My queen. Best day of my life.', 'p: A pawn. Well, it’s a start.'],
    iCapture: ['I took a {p}? I’ve let myself down.', 'Ugh, a {p}. Do you want it back?', 'This {p} will ruin my average.', 'q: Your queen? This is a nightmare.'],
    youCheck: ['Ooh, check. It’s happening.', 'You found my king. I left a light on.', 'Check. Yes. Warmer.'],
    iCheck: ['Check? How did that get there?', 'I gave check. I feel unwell.', 'Check. Ignore me, I’m having a bad day.'],
    youSlip: ['Hey. Bad moves are my job.', 'I liked it. Don’t take that as advice.', 'Please. There’s only room for one of me.'],
    youShine: ['Great move. Do forty more like it.', 'Yes. More of that, towards my king.', 'Lovely. I feel worse already.'],
    youWin: ['I lost. I’d like to thank my pawns.', 'Checkmate. Frame it. I look terrible.', 'We did it. Mostly me.'],
    iWin: ['I won. I want to speak to a manager.', 'This is the worst thing I’ve ever done.', 'A win? Not in front of my family.'],
    draw: ['A draw. I can’t even lose properly.', 'That’s half a point too many.', 'Not a loss. I’ll have to lie at home.'],
  },
  draw: {
    start: ['Shall we call it even and lie down?', 'Hello. I brought a blanket.', 'Wake me if anybody’s winning.'],
    youCapture: ['My {p} needed the rest.', 'One {p} fewer to tuck in.', 'Shh. That {p} had only just nodded off.', 'q: My queen. She did snore.'],
    iCapture: ['Your {p} looked tired.', 'I’ve put your {p} to bed.', 'Quieter without the {p}, isn’t it?', 'q: Your queen’s asleep. Tiptoe.'],
    youCheck: ['Check? At this hour?', 'My king was just dozing off.', 'Could you check more quietly?'],
    iCheck: ['Sorry, I rolled over. Check.', 'Check. Don’t get up.', 'Check. Then we rest.'],
    youSlip: ['I had my eyes closed. What happened?', 'Never mind. Have a cushion.', 'It’ll look better after a nap.'],
    youShine: ['Good move. I sat up for that one.', 'Oh. I’ll need both eyes open for this.', 'Very nice. Very alarming.'],
    youWin: ['You win. I’ll be under the blanket.', 'Well done. Now, about that nap.', 'A winner. How exhausting for you.'],
    iWin: ['I won. I’ll never get to sleep now.', 'Checkmate. That went too far.', 'Oh dear. I only wanted half.'],
    draw: ['Perfect. Nobody touch anything.', 'A draw. I’ll sleep like a log.', 'Half each. It’s all I ever wanted.'],
  },
  berserk: {
    start: ['Attack. That’s it. That’s the plan.', 'Which one’s your king? No reason.', 'I’ve had no breakfast. I’ve had a drum.'],
    youCapture: ['Who needs a {p}? Charge.', 'The {p} knew what it signed up for.', 'My {p} went loudly. Good.', 'q: My queen. Now I’m cross.', 'r: My rook. It had terrible war cries.'],
    iCapture: ['I don’t go around a {p}.', 'Smashed a {p}. Felt calm. It’s passed.', 'One {p} down. Where’s the king?', 'q: Your queen. Even I went quiet.'],
    youCheck: ['Attacking kings is my thing.', 'Check? Rude. I like it.', 'I have a king? Since when?'],
    iCheck: ['Check. This is my indoor voice.', 'Check. That was me knocking.', 'Check. Tell your king I said hello.'],
    youSlip: ['Happens to every warrior. Swing again.', 'Walk it off. I always do.', 'I once charged the wrong way. Twice.'],
    youShine: ['Strong move. I’ve bitten my axe.', 'Yes. That. Do you want a helmet?', 'Good. I’m shouting, but with respect.'],
    youWin: ['My king. I knew I’d forgotten something.', 'I lost. I’ll be shouting in the garden.', 'You win. Take the axe. You’ve earned it.'],
    iWin: ['I win. Sorry about the door.', 'Checkmate. I may need a lozenge.', 'Victory. I’ve broken the good drum.'],
    draw: ['A draw? I sharpened things for this.', 'Nobody won. I’ll go and hit a pillow.', 'Even. I don’t have a shout for that.'],
  },
  pacifist: {
    start: ['Hello. I hope nobody gets hurt.', 'I made a card for each of your pieces.', 'Could we just admire the board?'],
    youCapture: ['I forgive you. The {p} might, in time.', 'Goodbye, {p}. You were so polite.', 'Please be kind to my {p}.', 'q: Look after my queen. She likes jazz.', 'n: The knight likes a carrot at six.'],
    iCapture: ['The rules made me. Sorry, {p}.', 'I’ve apologised to your {p}. Twice.', 'I didn’t want your {p}. I had to.', 'q: Your queen. I’ll send flowers.'],
    youCheck: ['My king says hello. And help.', 'Check? Have I upset you?', 'It’s all right. He startles easily.'],
    iCheck: ['Check. I had no choice. Forgive me.', 'I’m so sorry. That’s technically check.', 'Check. I whispered it, if that helps.'],
    youSlip: ['It’s all right. I won’t say a word.', 'Be gentle with yourself. I insist.', 'These things happen to lovely people.'],
    youShine: ['Oh, well done. I’m happy for you.', 'Lovely. A little scary, but lovely.', 'I’d clap, but the horses might bolt.'],
    youWin: ['Congratulations. I knitted you a medal.', 'I’m glad it was you.', 'You won, and nobody raised their voice.'],
    iWin: ['I won? Oh no. Are you all right?', 'Checkmate. I’ll never forgive myself.', 'Every move I had was checkmate. I looked.'],
    draw: ['Nobody lost. I might cry.', 'A draw. I’d hug you, but, fins.', 'Peace at last. Well done, both of us.'],
  },
  greedy: {
    start: ['Is that a chessboard or a menu?', 'I skipped lunch for this.', 'I’ll have one of everything.'],
    youCapture: ['I was saving that {p} for later.', 'My {p}. I’d only just buttered it.', 'You could’ve shared the {p}.', 'q: My queen. I don’t even feel hungry.'],
    iCapture: ['Your {p} needed salt.', 'Mmm, {p}.', 'I had the {p}. Compliments to the chef.', 'q: Queen. Finally, a proper meal.', 'r: Rook. Crunchy, like eating a shed.', 'b: Bishop. A little dry.', 'n: Knight. Strong taste of hay.', 'p: Pawn. I’m calling it a starter.'],
    youCheck: ['Check? Is that the bill?', 'Not at the table, please.', 'Hands off. That king’s not for eating.'],
    iCheck: ['Check. I can’t eat kings. I’ve tried.', 'Check. Are you finishing that king?', 'Check. Something smells royal.'],
    youSlip: ['It happens. I once ate the clock.', 'We all drop things. I eat off the floor.', 'Chin up. Have half a crumb.'],
    youShine: ['That was well cooked.', 'Chef’s kiss. I may eat the chef.', 'Good move. Can I lick the spoon?'],
    youWin: ['Beaten, like an egg.', 'I lost. Is there a buffet?', 'You win. I had my mouth full.'],
    iWin: ['Checkmate. Who’s clearing the table?', 'Delicious game. Could I get it to go?', 'I win. Does the trophy come with chips?'],
    draw: ['A draw. I’ll cut, you choose.', 'Half a point? That’s barely a snack.', 'Even. I’m still peckish.'],
  },
  mirror: {
    start: ['I like your style. I’ll be using it.', 'After you. No, after you.', 'Hello. Or did you say it first?'],
    youCapture: ['My {p}. I’ll remember how you did that.', 'You took a {p}. Now I want to.', 'Taking a {p}. I’m making notes.', 'q: My queen. I don’t feel like myself.'],
    iCapture: ['I took a {p}. It’s what you’d do.', 'Look, I’m you, with a {p}.', 'I took your {p}. It’s a tribute.'],
    youCheck: ['Check? Check. No, just you, then.', 'Ooh, check. Can I borrow that?', 'You have a king just like that one.'],
    iCheck: ['Check. I even did the face.', 'Check. How do I sound?', 'Check. I’ve been practising your voice.'],
    youSlip: ['That makes two of us.', 'If it helps, I was about to copy that.', 'I’d have done the same. I often do.'],
    youShine: ['Do it again, slower. I’m copying.', 'I want to be you when I grow up.', 'Great move. No, you say it to me now.'],
    youWin: ['Well played, me. Sorry, you.', 'You win. I’ll do your happy dance, too.', 'Good game. Good game. See? Still got it.'],
    iWin: ['I won. I was being you at the time.', 'Checkmate. I learned it all from you.', 'I win. So, in a way, you win.'],
    draw: ['A draw. Snap.', 'Equal. It’s like looking in a pond.', 'Same score. I couldn’t be prouder.'],
  },
  drunk: {
    start: ['Sharp as a pin. One fizzy water, please.', 'Very focused. Just me and my lemonade.', 'I shall play properly. Is this thing on?'],
    youCapture: ['Bye, {p}. Wait, I had a {p}?', 'My {p} floated off. Bubbles do that.', 'Which {p}? They keep moving.', 'q: My queen’s gone. Or she’s very small.'],
    iCapture: ['Hic. Was that your {p}?', 'I’ve got a {p}. It’s got me, too.', 'A {p}. I was reaching for my straw.'],
    youCheck: ['My king’s the tall wobbly one.', 'Check? I thought that was the doorbell.', 'Stop the board, please. It’s spinning.'],
    iCheck: ['Check. Or hiccup. No, check.', 'Check. I only leaned on it.', 'Check. I’m told that was me.'],
    youSlip: ['You’re fine. I said that to a lamp, too.', 'Sorry, I was counting bubbles.', 'Sixty-four squares. Who can keep track?'],
    youShine: ['Great move. Both of them.', 'I clapped and missed.', 'So good I fizzed.'],
    youWin: ['I lost? I thought this was cards.', 'Well played. I’ve congratulated a plant.', 'You win. I’ll just float here a bit.'],
    iWin: ['I won? I was trying to leave.', 'Did I win? Say it slowly.', 'Checkmate. Who’s been moving my pieces?'],
    draw: ['A draw. Of what? I can do a horse.', 'Even. Odd. One of those.', 'A tie? I’m not even wearing a shirt.'],
  },
}

/** How often a moment is worth a word. Start and the endings always are. */
const CHANCE: Partial<Record<Kind, number>> = {
  youCheck: 0.6, iCheck: 0.6, youPromote: 0.9, iPromote: 0.9, youCastle: 0.5, takeback: 0.5, hint: 0.4, slow: 0.7, youSlip: 0.7, youShine: 0.8,
}
const WORTH: Record<PieceSymbol, number> = { p: 0.3, n: 0.65, b: 0.65, r: 0.8, q: 1, k: 1 }

/** The lines that suit this moment, ready to say. */
function fit(lines: string[] = [], m: Moment): string[] {
  if (!('piece' in m)) return lines
  return lines.flatMap((l) => {
    const [, only, text] = l.match(/^(?:([pnbrq]+): )?(.*)$/)!
    return only && !only.includes(m.piece) ? [] : [text.replaceAll('{p}', PIECE_NAME[m.piece])]
  })
}

/** A short line in the bot's own voice, or null to stay quiet. Avoids repeating `recent` lines. */
export function banter(bot: string, m: Moment, recent: string[], rng: () => number = Math.random): string | null {
  const chance = 'piece' in m ? WORTH[m.piece] : CHANCE[m.kind] ?? 1
  if (rng() >= chance) return null
  const own = fit(VOICES[bot]?.[m.kind] ?? NEUTRAL[m.kind], m)
  const fresh = (lines: string[]) => lines.filter((l) => !recent.includes(l))
  const must = ['start', 'youWin', 'iWin', 'draw'].includes(m.kind)
  const pool = [fresh(own), ...(must ? [fresh(NEUTRAL[m.kind]), own] : [])].find((p) => p.length)
  return pool ? pool[Math.floor(rng() * pool.length)] : null
}
