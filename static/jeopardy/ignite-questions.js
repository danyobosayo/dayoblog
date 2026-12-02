/* PT’s Ignite board. Spelling prompts keep the word on the host card until reveal. */
const IGNITE_BOARD = {
  revision: "pt-2026-12-02",
  rounds: [{
    name: "Ignite Jeopardy!",
    values: [200, 400, 600, 800, 1000],
    dailyDoubles: 5,
    categories: [
      {
        title: "Bible",
        clues: [
          {"q": "According to Luke 2, Jesus was born in this town.", "a": "What is Bethlehem?"},
          {"q": "This was the name of the tax collector who climbed a tree to see Jesus.", "a": "Who is Zacchaeus?"},
          {"q": "According to Genesis 12, Abram set out for this land after leaving Haran.", "a": "What is Canaan?"},
          {"q": "Apostle Paul wrote this many books in the Bible.", "a": "What are 13 books?"},
          {"q": "This was the title of PT’s sermon last week.", "a": "What is In the Room, But Not in the Kingdom?"},
        ],
      },
      {
        title: "General Knowledge",
        clues: [
          {"q": "This is the largest ocean in the world.", "a": "What is the Pacific Ocean?"},
          {"q": "This country gifted the US the Statue of Liberty.", "a": "What is France?"},
          {"q": "You mix these two colors to make green.", "a": "What is blue and yellow?"},
          {"q": "There are many feet in a mile.", "a": "What is 5280 feet?"},
          {"q": "The “S” in HTTPS stands for this.", "a": "What is Secure?"},
        ],
      },
      {
        title: "Christian Music",
        clues: [
          { q: "Listen to the clip and name the song.", a: "What is Move Your Heart?", media: { type: "audio", src: "preview-audio/move-your-heart.mp3", previewOnly: true, buzzDuringPlayback: true } },
          { q: "Listen to the clip and finish the lyrics.", a: 'What is "Death could not hold you"?', note: "What a Beautiful Name.", media: { type: "audio", src: "clips/ignite/what-a-beautiful-name-clue.mp3", answerSrc: "clips/ignite/what-a-beautiful-name-answer.mp3", end: 11.6, buzzDuringPlayback: true } },
          { q: "Listen to the clip and name the song.", a: "What is Reign Above It All?", media: { type: "audio", src: "preview-audio/reign-above-it-all.mp3", previewOnly: true, buzzDuringPlayback: true } },
          { q: "Listen to the clip and finish the lyrics.", a: 'What is "Worthy of every song we could ever sing"?', note: "Build My Life.", media: { type: "audio", src: "clips/ignite/build-my-life-clue.mp3", answerSrc: "clips/ignite/build-my-life-answer.mp3", end: 15, buzzDuringPlayback: true } },
          { q: "Listen to the clip and name the song.", a: "What is Make Room?", media: { type: "audio", src: "preview-audio/make-room.mp3", previewOnly: true, buzzDuringPlayback: true } },
        ],
      },
      {
        title: "Figure It Out",
        clues: [
          {"q": "Six guests will sit at each of four tables. How many plates should you put out so every guest gets one?", "a": "What is 24 (plates)?"},
          {"q": "You have $30. Two pies cost $9 each and a bag of rolls costs $5. How much money is left?", "a": "What is 7 (dollars)?"},
          {"q": "A school is taking 156 students and 12 teachers on a field trip. Each bus can hold a maximum of 40 people and costs $250 to rent. Admission to the museum costs $15 per student, but teachers receive free admission. The school has a total budget of $4,000. After paying for transportation and admission, how much money will the school have remaining?", "a": "What is $410?"},
          {"q": "Each of four teams plays every other team once. How many games are played?", "a": "What is 6 (games)?"},
          {"q": "A 27-minute timer goes off at 6:03 a.m. in Dallas on Thanksgiving Day. What time was it in South Korea when the timer was set? Use Central Standard Time in Dallas.", "a": "What is 8:36 (p.m. KST)?"},
        ],
      },
      {
        title: "Sports",
        clues: [
          {"q": "Wearing jersey number 4, this NFL player is the starting quarterback for the Dallas Cowboys.", "a": "Who is Dak Prescott?"},
          {"q": "In mixed martial arts, the acronym UFC stands for this.", "a": "What is the Ultimate Fighting Championship?"},
          {"q": "This basketball player has the NBA’s all-time leading score.", "a": "Who is LeBron James?"},
          {"q": "This Olympic athlete won eight gold medals at a single Olympic Games in 2008.", "a": "Who is Michael Phelps?"},
          {"q": "This is the only Grand Slam tennis tournament played on a clay court.", "a": "What is the French Open?"},
        ],
      },
      {
        title: "Games",
        clues: [
          {"q": "This is the name of the virtual currency used in Roblox.", "a": "What is Robux?"},
          {"q": "In the world of competitive video gaming, the acronym CS:GO stands for this.", "a": "What is Counter-Strike: Global Offensive?"},
          {"q": "In this popular Roblox game, players adopt, raise, and trade pets.", "a": "What is Adopt Me!?"},
          {"q": "Legendary League of Legends player Faker is best known for playing this position.", "a": "What is Mid Lane (Mid Laner)?"},
          {"q": "This is the year Roblox was officially released to the public.", "a": "What is 2006?"},
        ],
      },
      {
        title: "Randomness",
        clues: [
          {"q": "This is the main ingredient in guacamole.", "a": "What is an avocado?"},
          {"q": "In the original Toy Story, this is the name of Andy's destructive next-door neighbor.", "a": "Who is Sid?"},
          {"q": "In Avengers: Infinity War, this is the planet where Thanos sacrifices Gamora to obtain the Soul Stone.", "a": "What is Vormir?"},
          {"q": "This animal has fingerprints so similar to humans that they can be difficult to distinguish, even under a microscope.", "a": "What is a koala?"},
          {"q": "This is the only letter of the English alphabet that does not appear in the name of any of the 50 U.S. states.", "a": "What is Q?"},
        ],
      },
      {
        title: "Spelling",
        clues: [
          {"q": "Listen to the host, then spell the word aloud.", "a": "Necessary"},
          {"q": "Listen to the host, then spell the word aloud.", "a": "Pharaoh"},
          {"q": "Listen to the host, then spell the word aloud.", "a": "Bureaucracy"},
          {"q": "Listen to the host, then spell the word aloud.", "a": "Onomatopoeia"},
          {"q": "Listen to the host, then spell the word aloud.", "a": "Anesthesiologist"},
        ],
      },
    ],
  }],
  finals: [],
};
