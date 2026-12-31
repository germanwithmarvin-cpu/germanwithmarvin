// "Taste" exercises shown on the public /level-test page right after the result,
// BEFORE the sign-up wall: 2 short, level-appropriate exercises the visitor can
// actually DO (no login), each with instant feedback AND an explanation — a real
// taste of how learning on the platform feels ("never just wrong — here's why").
// English chrome (the landing is English); the German sentences are the content.

export type TasteLevel = "A1" | "A2" | "B1" | "B2";

export type TasteItem = {
  prompt: string;        // German sentence with a gap "___"
  translation: string;   // English gloss, so beginners aren't lost
  options: string[];     // 3 choices
  correct: number;       // index of the correct option
  explain: string;       // English "why" — **bold** marks key words
};

export const TASTE: Record<TasteLevel, TasteItem[]> = {
  A1: [
    {
      prompt: "Ich ___ Deutsch.",
      translation: "I ___ German.",
      options: ["lerne", "lernst", "lernen"],
      correct: 0,
      explain: "With **ich**, regular verbs end in **-e**: ich lern**e**, ich wohn**e**, ich spiel**e**.",
    },
    {
      prompt: "Das ist ___ Apfel.",
      translation: "That is ___ apple.",
      options: ["ein", "eine", "einen"],
      correct: 0,
      explain: "**Apfel** is masculine (der Apfel). As the subject it takes **ein** — *eine* is feminine.",
    },
  ],
  A2: [
    {
      prompt: "Gestern ___ ich ins Kino gegangen.",
      translation: "Yesterday I ___ to the cinema.",
      options: ["bin", "habe", "war"],
      correct: 0,
      explain: "**gehen** forms the perfect with **sein**: ich **bin** gegangen. Movement verbs use *sein*, not *haben*.",
    },
    {
      prompt: "Ich interessiere mich ___ Musik.",
      translation: "I'm interested ___ music.",
      options: ["für", "auf", "an"],
      correct: 0,
      explain: "**sich interessieren** always pairs with **für**: Ich interessiere mich **für** …",
    },
  ],
  B1: [
    {
      prompt: "Ich weiß nicht, ___ er heute kommt.",
      translation: "I don't know ___ he's coming today.",
      options: ["ob", "wenn", "dass"],
      correct: 0,
      explain: "For an indirect yes/no question use **ob** (whether). **wenn** means *if/when* for conditions — different job.",
    },
    {
      prompt: "Der Mann, ___ ich geholfen habe, ist mein Nachbar.",
      translation: "The man ___ I helped is my neighbour.",
      options: ["dem", "den", "der"],
      correct: 0,
      explain: "**helfen** takes the dative, so the relative pronoun is **dem** (masculine dative), not the accusative *den*.",
    },
  ],
  B2: [
    {
      prompt: "___ des schlechten Wetters sind wir spazieren gegangen.",
      translation: "___ the bad weather, we went for a walk.",
      options: ["Trotz", "Wegen", "Während"],
      correct: 0,
      explain: "**Trotz** (+ genitive) = *despite*. **Wegen** would mean *because of*, which flips the meaning.",
    },
    {
      prompt: "Es wird erwartet, dass die Preise weiter ___.",
      translation: "Prices are expected to keep ___.",
      options: ["steigen", "steigern", "stiegen"],
      correct: 0,
      explain: "**steigen** = to rise on its own. **steigern** = to increase *something* (needs an object). Here → **steigen**.",
    },
  ],
};
