import { db } from './db';
import { addDays, todayISO } from './utils/dates';

/** every editable website setting, with its default value */
export const DEFAULT_SETTINGS: Record<string, string> = {
  academyName: 'Royal Knights Chess Academy',
  /* branding – used by the website AND the admin panel */
  logo: '',                  // uploaded image path, empty = default knight icon
  primaryColor: '#1B4332',   // buttons, header, sidebar, hero
  accentColor: '#F0D9B5',    // logo tile, highlight buttons, announcement bar
  secondaryColor: '#B58863', // labels, chessboard dark squares
  tagline: 'Think ahead. Play with purpose.',
  heroTitle: 'Build champions, one move at a time',
  heroSubtitle: 'Structured coaching for kids and adults – from the first pawn move to rated tournament play.',
  aboutTitle: 'About the academy',
  aboutText:
    'We are a community chess academy that has trained hundreds of young players since 2018. Our certified coaches combine ' +
    'classical training with modern tools: tactics drills, opening repertoires, endgame technique and regular tournament practice.\n\n' +
    'Every student gets a level assessment, a batch that fits their strength and monthly progress reports that parents can follow.',
  mission: 'To make chess a lifelong habit that builds focus, patience and confidence.',
  vision: 'A chess board in every home and a strong player in every school.',
  foundedYear: '2018',
  phone: '+91 98765 00000',
  whatsapp: '+91 98765 00000',
  email: 'hello@chessacademy.com',
  address: '21 Knight Street, Mumbai, India',
  hours: 'Mon – Fri 4 pm – 8 pm · Sat – Sun 9 am – 1 pm',
  mapUrl: '',
  facebook: '',
  instagram: '',
  youtube: '',
  admissionsOpen: 'true',
  announcement: 'Admissions open for the new term – book a free trial class!',
  footerText: 'Teaching strategic thinking through the royal game.',
};
export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

export function seedCmsIfEmpty() {
  const ins = db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) ins.run(k, v);

  if (!db.prepare('SELECT 1 FROM programs LIMIT 1').get()) seedCms();
}

export function seedCms() {
  db.transaction(() => {
    db.exec('DELETE FROM programs; DELETE FROM posts; DELETE FROM testimonials; DELETE FROM gallery; DELETE FROM faqs; DELETE FROM enquiries;');

    const p = db.prepare(`INSERT INTO programs (title, level, age_group, description, schedule, duration, fee, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    p.run('Little Pawns', 'Beginner', '5 – 8 years',
      'A playful first course: how the pieces move, basic checkmates and good habits at the board, taught through stories and mini-games.',
      'Sat & Sun · 9:00 – 10:00 am', '3 months', '₹2,000 / month', 1);
    p.run('Foundation', 'Beginner', '8 – 14 years',
      'Opening principles, simple tactics (forks, pins, skewers), basic endgames and playing complete games with notation.',
      'Mon / Wed / Fri · 4:00 – 5:30 pm', '6 months', '₹2,500 / month', 2);
    p.run('Intermediate', 'Intermediate', '10+ years',
      'Positional play, building an opening repertoire, calculation training and rook endgames. Regular rated practice games.',
      'Tue / Thu · 5:00 – 7:00 pm', '6 months', '₹3,000 / month', 3);
    p.run('Tournament Elite', 'Advanced', 'Rated players',
      'Deep preparation for FIDE-rated events: game analysis, opponent preparation, time management and tournament psychology.',
      'Sat · 2:00 – 6:00 pm + online', '12 months', '₹4,500 / month', 4);
    p.run('Adult Beginners', 'Beginner', '18+ years',
      'Never too late! A relaxed evening course for adults who want to learn properly or come back to the game.',
      'Wed · 7:00 – 8:30 pm', '3 months', '₹2,000 / month', 5);

    const today = todayISO();
    const post = db.prepare(`INSERT INTO posts (title, slug, category, excerpt, body, published, published_at) VALUES (?, ?, ?, ?, ?, 1, ?)`);
    post.run('Anika wins the Friendly Practice Match', 'anika-wins-friendly-practice-match', 'Results',
      'An unbeaten 4.5/5 for Anika Patel at our latest practice event.',
      'Our students competed in the Friendly Practice Match at the academy training room.\n\nAnika Patel finished first with an unbeaten 4.5/5, followed by Arjun Mehta on 3.5/5. Well done to everyone who played – every game is a lesson!',
      addDays(today, -9));
    post.run('Admissions open for the new term', 'admissions-open-new-term', 'Announcement',
      'New batches for beginners and intermediate players start next month. Book a free trial class.',
      'We are opening new batches for the coming term.\n\nAll new students start with a free trial class and a level assessment so we can place them in the right batch. Use the Enroll form on this website or call us to reserve a seat.',
      addDays(today, -4));
    post.run('5 habits of strong young chess players', 'five-habits-of-strong-young-players', 'Training Tips',
      'Small daily habits that make a big difference over a season.',
      '1. Solve a few tactics every day.\n2. Write down your moves in every serious game.\n3. Review your losses with a coach.\n4. Study endgames – they decide more games than openings.\n5. Get enough sleep before tournaments!',
      addDays(today, -1));

    const t = db.prepare('INSERT INTO testimonials (name, role, text, rating, sort) VALUES (?, ?, ?, ?, ?)');
    t.run('Rajesh Mehta', 'Parent of Arjun', 'The monthly progress reports are excellent. Arjun went from casual player to winning school tournaments in a year.', 5, 1);
    t.run('Sunita Sharma', 'Parent of Priya', 'Coaches are patient and friendly. Priya looks forward to every class and her concentration at school has improved.', 5, 2);
    t.run('Karthik R.', 'Adult student', 'I joined the adult beginners course at 35 – best decision. Structured lessons and a lovely community.', 4, 3);

    const f = db.prepare('INSERT INTO faqs (question, answer, sort) VALUES (?, ?, ?)');
    f.run('What age can my child start?', 'Children can start from 5 years old in our Little Pawns programme. There is no upper age limit – we also run adult batches.', 1);
    f.run('Is there a trial class?', 'Yes. Every new student gets one free trial class and a short level assessment.', 2);
    f.run('Do you offer online classes?', 'Our Tournament Elite programme includes online sessions. Other batches are in-person at the academy.', 3);
    f.run('How do parents track progress?', 'Parents and students can log in to the student portal or mobile app to see attendance, assessment scores and coach comments.', 4);
    f.run('Do students play tournaments?', 'Yes – we organise academy tournaments and take students to school, inter-school and rated events.', 5);

    const e = db.prepare(`INSERT INTO enquiries (type, name, email, phone, student_name, student_age, program, message, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`);
    e.run('admission', 'Meera Iyer', 'meera@mail.com', '+91 90000 11111', 'Aditya Iyer', 9, 'Foundation', 'He knows how the pieces move. Which batch is right?', 'New', '-5 hours');
    e.run('contact', 'Farhan Ali', 'farhan@mail.com', '+91 90000 22222', '', null, '', 'Do you run summer camps?', 'Contacted', '-2 days');
  })();
}
