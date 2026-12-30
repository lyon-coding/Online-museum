// The guided story: one painting per step, answering "how does one movement become another?".
// `painting` must be the exact title of a painting in js/data/artists.js that hangs in the
// artist's main room (not in a series wing). Steps whose painting has no free image are skipped.

export const STORY = [
  {
    room: 'manet', painting: 'Le Déjeuner sur l\'herbe',
    title: 'Paint your own time',
    text: 'Serious painting meant history and myth, smoothly modelled from light to dark. Manet borrows his poses from an engraving after Raphael, but paints Parisians of his own day in flat, frontal light. The Salon refuses it. Younger painters see permission: paint modern life, and let the paint show.'
  },
  {
    room: 'monet', painting: 'Impression, Sunrise',
    title: 'Take it outdoors',
    text: 'Monet keeps Manet\'s modern subjects and visible brushwork, but leaves studio light behind. Here the harbour matters less than the mist, the orange sun and its reflection at one moment. Light itself becomes the subject. In 1874 a critic mocks the title, and Impressionism has its name.'
  },
  {
    room: 'seurat', painting: 'A Sunday Afternoon on the Island of La Grande Jatte',
    title: 'Turn the impression into a system',
    text: 'The Impressionists worked fast and by instinct. Seurat slows down: he sets small touches of pure colour side by side, guided by colour science, and makes his strollers as still as a frieze. Colour can now be organised by a method, not only observed.'
  },
  {
    room: 'gauguin', painting: 'Vision After the Sermon',
    title: 'Stop copying nature',
    text: 'Gauguin showed with the Impressionists, then turned against painting only what the eye sees. This field is red because the vision needs it to be. Flat shapes and dark outlines recall Japanese prints and stained glass. Colour no longer describes something: it means something.'
  },
  {
    room: 'vangogh', painting: 'The Starry Night',
    title: 'Let the brush carry the feeling',
    text: 'In Paris, Van Gogh discovers the bright, broken colour of the Impressionists and of Signac. Then he pushes it past observation. Every stroke has a direction, and the whole sky moves. The painting shows less what a night looks like than what it feels like.'
  },
  {
    room: 'cezanne', painting: 'The Basket of Apples',
    title: 'Rebuild the picture',
    text: 'Cézanne learned Impressionism beside Pissarro, but wanted something more solid. Look at the table: its edge does not line up on either side of the cloth, and the bottle leans. Several viewpoints share one canvas. Cubism will start from here.'
  },
  {
    room: 'munch', painting: 'The Scream',
    title: 'Emotion bends the world',
    text: 'Munch takes Gauguin\'s flat colour and Van Gogh\'s charged line and points them inward. Sky, water and land bend in waves around one frightened figure. The outside world is redrawn by an inner state. That idea is the heart of Expressionism.'
  },
  {
    room: 'matisse', painting: 'Woman with a Hat',
    title: 'Set colour free',
    text: 'Signac\'s pure colour, Van Gogh\'s intensity and Gauguin\'s flat areas come together in Matisse. The face has green and violet shadows because the picture needs them, not because the sitter had them. A critic calls these painters "fauves", wild beasts.'
  },
  {
    room: 'gris', painting: 'Portrait of Pablo Picasso',
    title: 'Break the object into planes',
    text: 'In 1907 a large Cézanne retrospective shows Paris his shifting viewpoints. Picasso and Braque turn them into Cubism, and Gris makes the method easy to see: a diagonal grid, with each section lit from its own direction. The sitter is still there, but the structure now leads.'
  },
  {
    room: 'mondrian', painting: 'Flowering Apple Tree',
    title: 'From tree to grid',
    text: 'Mondrian discovers Cubism and follows its logic further than its inventors did. The branches become short curved and straight lines that spread across the canvas. Without the title you would not find the tree. Within ten years only straight lines and plain colours will remain.'
  },
  {
    room: 'kandinsky', painting: 'Composition VII',
    title: 'The other road: colour as music',
    text: 'Kandinsky reaches abstraction from the opposite side. He starts from Expressionism and the freed colour of the Fauves, not from the Cubist grid. If music can move us without imitating anything, he argues, so can colour and line.'
  },
  {
    room: 'malevich', painting: 'Black Square',
    title: 'Start again from zero',
    text: 'Malevich passed through Cubism too, then removed everything: object, depth, story, almost all colour. He called this the "zero of form". It looks like an ending, but he meant a beginning, a new language made only of shapes.'
  },
  {
    room: 'lissitzky', painting: 'Beat the Whites with the Red Wedge',
    title: 'Put abstraction to work',
    text: 'Malevich\'s shapes leave the gallery. In this civil-war poster a red triangle drives into a white circle, and anyone in the street can read it. From here abstract form moves into posters, books, furniture and buildings: Constructivism and the Bauhaus.'
  },
  {
    room: 'schwitters', painting: 'Merz Picture 9b (The Big I Picture)',
    title: 'Distrust everything, even art',
    text: 'The First World War leaves many artists unable to believe in order or beauty. Dada answers with chance, nonsense and rubbish. Schwitters takes Cubist collage and builds it from tickets, labels and printed scraps. Anything can now be art.'
  },
  {
    room: 'miro', painting: 'The Carnival of Harlequin',
    title: 'Follow the dream',
    text: 'In Paris in 1924, André Breton gives Dada\'s revolt a purpose: exploring dreams and the unconscious. In this picture Miró lets small creatures and signs float freely through a room. After 1945, young painters in New York will take up that freedom, and the story goes on.'
  }
];
