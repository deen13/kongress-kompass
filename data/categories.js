/* Von Hand geprüfte Kategorien für Events ohne Track, Stand 23.12.2026.
 * Nur Fälle, in denen Titel und Art im Fahrplan nichts oder das Falsche sagen.
 * Alles andere ordnet categoryOf in app.js nach Regeln zu, auch neue Events.
 *
 * Schlüssel: die ersten 12 Zeichen der GUID ohne Bindestriche.
 * Werte: podcast, workshop, meetup, games, music, talk, other.
 */
window.EVENT_CATEGORIES = {
  // workshop
  '411ded599e98': 'workshop', // A Primer on LLM Security and Secure LLMOps
  '37443430b2e9': 'workshop', // ABNORMAL: what would happen if we stop acting surprised?
  'b444315d9863': 'workshop', // Art of Card Shuffling - Cardistry for Beginners
  '134a86036ac7': 'workshop', // Build Your Own Air Quality Sensor
  'e511d3219b08': 'workshop', // Build Your Own Satellite Ground Station
  'a9d5ee7cedfa': 'workshop', // Building grassroots communication infrastructure
  '3b1c45886a18': 'workshop', // Calculating on Real Quantum Computers
  'bf33c3de08d0': 'workshop', // Calculating on Real Quantum Computers
  'cebae185ab8f': 'workshop', // Calculating on Real Quantum Computers
  'cc36f03b1afb': 'workshop', // Calculating on Real Quantum Computers
  '80f4516fad62': 'workshop', // Coding my own CI System (NixOS) + Gradient Install Party
  '012743fe0751': 'workshop', // Create Your Individual Fluffy Cat Ears | Bastle Deine individuellen Fl
  '75e44c9dc56c': 'workshop', // CSS for newbies
  '11b56569b1fe': 'workshop', // CYBERWITCHING with the Chaos
  'efa5347dcf97': 'workshop', // Dabao board walkthrough + hello world: secure computing at the edge
  '6f4ead83e1da': 'workshop', // Dante / AES67 / SMPTE ST 2110 / PTP Tinkering Session
  '5e9228c41ec1': 'workshop', // Designing Your Relationships - Exiting the Escalator and Shaping Your 
  '94ac18158b82': 'workshop', // Designing Your Relationships - Exiting the Escalator and Shaping Your 
  '5c85c49c89b0': 'workshop', // Designing Your Relationships - Exiting the Escalator and Shaping Your 
  'bc327701cd44': 'workshop', // Digital Rite of Passage: Try the Conversations
  '02a80bdff7ea': 'workshop', // Digitale Soziale Verteidigung - Digitale Schutzansätze in Zeiten autor
  '234af0576391': 'workshop', // Draw an Animation on an LED Badge (self-guided)
  '6dfd7bbc2380': 'workshop', // Drone Hacking 101
  '2fb84c9791d4': 'workshop', // Edge-Ai hacking
  '5938340c2b01': 'workshop', // Forced Happiness - Positive Affirmations for s-Types (or anyone really
  '07040d6652cf': 'workshop', // Formal verification quick-dive: proving Alberti's cipher in Lean
  '5a2719646773': 'workshop', // Git for absolute beginners
  '0260a4ffeb0f': 'workshop', // Grow Your Own Bioluminescent Light
  'a86673e1b17b': 'workshop', // Grow Your Own Bioluminescent Light
  '74873b465eb5': 'workshop', // Hack Your LED Badge with Pixel Art and Animations (self-guided)
  '29e84d7b6632': 'workshop', // Hack Your LED Badge with Pixel Art and Animations (self-guided)
  '82e71f4e6aa7': 'workshop', // Hacking LLM Chatbots
  '9b203bd04c53': 'workshop', // Haskell Intro Tutorial
  'f0032e848171': 'workshop', // How to Hair: Haarpflege-Wissen und (einfachen) Frisuren
  '031f941816aa': 'workshop', // Introduction to contact improvisation (dance)
  '7fb585b04065': 'workshop', // Kat Key Holder DIY Basteln
  '48c92a46cfb7': 'workshop', // Make a Looping LED Animation on LED Badges (self-guided)
  'e5caa77e3293': 'workshop', // Malware Analysis and Binary Triage
  'c5f582695360': 'workshop', // Matrix Moderation Installation Party
  'b0b82f0a512f': 'workshop', // my mind map to your mind map – MultiMindMatrix hands-on
  '6adf234bb9f9': 'workshop', // Nalbinding introduction
  'e079c0ea4c4b': 'workshop', // NixOS Install Party
  'e9b1af302626': 'workshop', // Numerical Weather Prediction
  '4a6d7ce14b20': 'workshop', // Post-Congress-Buddy-Button-Session
  '2b851668f75a': 'workshop', // Programming LED Badges with Python (self-guided)
  '3ed6c3b07427': 'workshop', // Pwn Basics: Break a LLM app and find out it's still just a web app
  'f47027ff0f13': 'workshop', // Quantum Computers for N00bs
  '7fa09d8b9fea': 'workshop', // Run LoRa Mesh-Software with USB direct-SPI Hardware
  'c36628f95414': 'workshop', // Science up your Game
  'bb792cc73a95': 'workshop', // Setting up your own local AI
  '2f38cccd8648': 'workshop', // Software Defined Radio Capture The Signal (SDRCTS)
  '6c944ede2547': 'workshop', // Soldering for Beginners, and Everyone
  'b65a2808b75e': 'workshop', // Start knitting: DIY Pride Pins
  '23ce27366bdd': 'workshop', // Textile Hacking: An introduction
  'a3d5528ee79b': 'workshop', // The Alberti Disk: build a 15th-century cipher machine
  '4a856e91ced8': 'workshop', // What is malware and why is it impossible to detect?
  'f8b67e46b62c': 'workshop', // Writing your own ZK proofs with Halo2
  '2b9d094492ed': 'workshop', // Writing your own ZK proofs with Halo2
  // meetup
  '345c7ee64058': 'meetup', // 💿 next /etc ?!
  '8f2daca82885': 'meetup', // AI Safety and X-Risk
  '0fbef12ac8a8': 'meetup', // Aller guten Dinge sind vier? Berlin FediDay 2027 needs YOU!
  '115e25bc0b59': 'meetup', // Am Arsch des Fediverses/At the bottom of the Fediverse 2.0
  'aafb08153bbc': 'meetup', // AMA: Ich war Waldbesetzerin und bin Vollzeitaktivistin
  '63da50d4cd2a': 'meetup', // Anoxinon e.V.
  'a9a2024f0515': 'meetup', // Azubi Austausch
  'fe2d1ff478dd': 'meetup', // Beyond Small Talk – Meet fellow creatures (DE)
  '48ecead6595f': 'meetup', // Bikesharing selber machen: Infodump, Fragen und Austausch
  '6bde4a4c6c1b': 'meetup', // C. H. a. o. S.
  '5ce6c3154574': 'meetup', // Chaos Cannabis Cup
  '51da373d0fe5': 'meetup', // Chaos Cannabis Cup @HouseOfTea
  '3d6b037e68b6': 'meetup', // Chaos Cat Cuddlepile
  'a08c5a476d12': 'meetup', // Chaos meets Museumsbahn
  'a8b6f0d2da2b': 'meetup', // ChaosMentors Social Event
  'e8214c024caf': 'meetup', // Connection for introverts, extroverts and anyone in between
  'ce4883ebfed7': 'meetup', // Crafting und Behinderung - Austauschrunde
  'b34a25ab9e88': 'meetup', // Das Bahnchaos
  'f58058944dd3': 'meetup', // Datenschutz-Sprechstunde
  'b5b114174bd2': 'meetup', // Decentralised Video Roundtable
  'c980761bd9b7': 'meetup', // Dein Staat will alles agentifizieren: Bedenken, Fragen und WTFs
  '2c19ef0a22cc': 'meetup', // Discussion: Are Quantum Computers Worth Teaching to High School Studen
  'eb36594ff05e': 'meetup', // EU CRA Selbsthilfegruppe
  'fec7da576b98': 'meetup', // FLINTA Cruising: An Orgyniser Q&A
  '3b5a3dc238a8': 'meetup', // Für mehr HAss im Space: Heiterer Ideenaustausch zu Home Automation
  '4ce99b667b5c': 'meetup', // Germany × Taiwan: Let's Build Civic Tech together!
  'c763e82673cc': 'meetup', // Gesprächsrunde über Beziehungsnormen und Beziehungen abseits davon
  'ab520ae503a3': 'meetup', // Gesundheit besser digitalisieren
  'e381b742a8e8': 'meetup', // Haecksen-Picnic
  'e362bf2b5ead': 'meetup', // KI in der Softwareentwicklung - Austausch
  'f8364fd0b64f': 'meetup', // komona plenary
  '5bce8e600610': 'meetup', // Machine Learning & AI Tool Exchange
  'fe7960aa3076': 'meetup', // Matrix Homeserver Decentralisation Working Group
  'e2cfc16723ec': 'meetup', // Meet the Funders: Sovereign Tech Agency, NLnet, Prototype Fund
  '01e8f2c5a6bd': 'meetup', // Mitgliederabend - Eine Vorführung
  '0800e5902b8e': 'meetup', // Modellprojekte für Model Citizen
  '3b3fb0f879e5': 'meetup', // nazismelden.org - ask us anything
  '812ec394e54e': 'meetup', // Neurodivergente Kinder - Austausch unter Eltern (Teil 2)
  'd31356ddfd3d': 'meetup', // OnBoarding SCC@40C3
  'efd75346f907': 'meetup', // Organizing a new Dutch hacker event
  '9de7146bedea': 'meetup', // Organizing CTFs in the future
  'a5179f890816': 'meetup', // Payload Picnic
  'ab10e2c3fbc7': 'meetup', // PhD Advice
  '6a9cca0741d7': 'meetup', // Queer-feminist organizing against the authoritarian turn
  '21f0eaf0d35d': 'meetup', // Queer-feminist organizing against the authoritarian turn
  '1db9f0cc53e8': 'meetup', // Reti-curious - heard of Reticulum?
  '78f78088a46d': 'meetup', // Reti-curious - heard of Reticulum? @HouseOfTea
  'e659c4988634': 'meetup', // Revolutionary Demonology: collective sense-making
  '6765a4bbf9e8': 'meetup', // Safer sex with deltachat!
  '0c533084adcb': 'meetup', // Schwarze Tomaten in F3: Wir züchten violettes Chaos
  '0c6755f2f767': 'meetup', // Science Caching
  'f268ffc2c900': 'meetup', // Selbst und ständig – oder frei und selbstbestimmt? Der Freelancer-Fish
  'af7d27d1165c': 'meetup', // Selbsthilfegruppe Verwaltung – Vom Verwalten zum Gestalten
  '13f163dbe026': 'meetup', // Should AI be banned?
  '2c8621bf8d5e': 'meetup', // sneakerweb sneakmeet
  'b04e18150766': 'meetup', // Stitch and Bitch
  'b34ead56392d': 'meetup', // Symbiocracy: developing a better future scientifically – meet the Symb
  '01ba4606aa26': 'meetup', // tech from below
  'ddf47712790d': 'meetup', // Tech workers about their work conditions
  'c03e51749462': 'meetup', // The Future of Reticulum
  '82ad1175798c': 'meetup', // The ISA Beneath the ISA: Extended Q&A and Microcode Discussion
  'cdf7f4102df6': 'meetup', // Vegan Chaos: Bring-Along Fingerfood Brunch
  '65dd0f62a50b': 'meetup', // Vegan Chaos: Farewell & Planning
  'ea313428ca13': 'meetup', // Vegan Chaos: Welcome Meet & Greet
  '8d10bc642c06': 'meetup', // VOC exchange
  '53b7c286781f': 'meetup', // Welcome to the House of Tea \o/ <3
  'fe209a0ac29a': 'meetup', // What #DID you do? Ein Jahr DI.Day – Eure Geschichten, eure Erfahrungen
  // music
  '9cc0373fb78d': 'music', // Agente Costura
  'd4d475379a27': 'music', // Animacies
  '59f7ca9f3828': 'music', // CCChoir Rehearsal 1
  '46a5f060d7f6': 'music', // CCChoir Rehearsal 2
  'f6a9e046fb6c': 'music', // Cluster-40C3
  '50a7b085db4c': 'music', // Electronic Instruments Jam Session (read description!)
  '9982b5bef60f': 'music', // Gemeinsam feministische Lieder singen
  '49f0ceb00ff7': 'music', // Glitchaoke
  'bf5ce3f3d636': 'music', // Gutenachtgeschichten mit Nolo
  'b9f4db09a070': 'music', // Gutenachtgeschichten mit Nolo
  'bd17495544c3': 'music', // Gutenachtgeschichten mit Nolo
  'dba734676580': 'music', // Klavierpunk und die Utopien eines Realisten
  '8ece8f09da76': 'music', // LOVE WORK MACHINE
  'f15cd5a007c1': 'music', // LOVE WORK MACHINE
  'e736134210e6': 'music', // Noisy Improvised Concert on Analog&Digital Modular Synths (live)
  'cfab835caca0': 'music', // Offene Probe des Nasenflötenorchester / Open Rehersal - Noseflute Orch
  '03f7fdcee39f': 'music', // Opening Jam
  '53fef6445bbb': 'music', // Psychic Radio
  '395834c5c527': 'music', // quantcept
  'a33485f286ca': 'music', // Say It Out Loud: Real Stories of Being Left Out and Being Seen!
  '876281934854': 'music', // Uraufführung KAMISHIBAI „Noch ohne Titel“
  'fe841d3cb3b5': 'music', // Zwischen Ordnung und gelebter Realität
  // talk
  'ff1527a3c06a': 'talk', // »Rote Zone« und Räumung der Rigaer 94 - Testballon für den Polizeistaa
  '73614cd0171a': 'talk', // An Overview of Gravity
  'b7d4237e8b43': 'talk', // Art and Science
  'f5dfb2de757e': 'talk', // Breakdown of a Breakthrough: Navier–Stokes Blows Up
  '31f8991b59e1': 'talk', // Breakdown of a Breakthrough: Poincaré Conjecture and Picking Mushrooms
  'f230539979fd': 'talk', // Breakdown of a Breakthrough: Quantum Electrodynamics and Yang–Mills Th
  'e23c99cc9350': 'talk', // Breakdown of a Breakthrough: Riemann Hypothesis and the Music of the P
  '447846a6ba67': 'talk', // Breaking Open Hearing Technology
  'fbc35d1b6b97': 'talk', // BündnisOst
  '19d5af2c6414': 'talk', // Compiler Ghost Stories
  '7479bff9229d': 'talk', // Crazy Quantum Phenomena
  'f19df54cb103': 'talk', // Das Herrschaftsfraktal - auf dem Weg zu einer Supertheorie der Gesells
  '3a03f82398b9': 'talk', // Digital Divide: Inklusive IT-Sicherheit und Teilhabe in der Cybernatio
  'f5564678084e': 'talk', // Digitaler Nachlass geregelt?
  'dee0ffa33103': 'talk', // Do you have trust issues with your AI?
  '6a378375f2fa': 'talk', // DSEI Germany? Keine Rüstungsmesse in Hannover!
  '7948a0d88f3f': 'talk', // Einführung in Radikale Therapie
  '2fe5ebaeea90': 'talk', // Es gibt ein richtiges Leben neben dem falschen Von Model Citizens zu M
  'a07ec85cf5a6': 'talk', // Fedi.Legal – the Fediverse Law Blog
  '467ac0d94e12': 'talk', // Fediverse für Millionen – ohne Zentralisierung der Macht und Autoritar
  'dc59747e4ff4': 'talk', // Fediverse für Millionen – ohne Zentralisierung der Macht und Autoritar
  'b99eb2c64846': 'talk', // FLINTA* in Mathematics
  '147d227ab943': 'talk', // Flood the Zone with Git! Mit Innovationen im Fediverse gegen Big Tech
  '1346d438c612': 'talk', // FOSS-Hardware-Upgrades: „End of 10“ im Jahr 2027 & die „Own Your Phone
  'c5447ff5e8dd': 'talk', // Gegen die Angst - Was will der intersektionale Anarchismus?
  '4dcf4c7e9966': 'talk', // Glut & Flut: The City as a Game Board, Built from Open Data
  '0dadc092eaf5': 'talk', // Great Science Fiction Books
  '7de0600e9093': 'talk', // Greg Egan's Diaspora: The Minds That Left Reality
  '2aea66ca7a6c': 'talk', // Greg Egan's Permutation City: What if consciousness was Turing-computa
  '91a595073ea8': 'talk', // Hacking Nuclear Fusion - jenseits von ITER
  'b1227b059eb7': 'talk', // How Megacorps Work
  'fcbcc5766c0e': 'talk', // How to create queer art by piercing and electrocuting yourself with Ny
  'ad6b39165ab0': 'talk', // ImmoscoutWatch - 1 Jahr auf dem digitalen Wohnungsmarkt
  '0eeffea81076': 'talk', // Introduction into Anarchism
  'ad8d79da1c04': 'talk', // Kinky Transfem Fanfiction - Talk and Discussion
  'a10b17affaf6': 'talk', // Kleindatenverein: Digital-O-Mat-Bau und Landtagswahlen 2027
  'f0f4bc6cbde0': 'talk', // Knitting Machine Show & Tell
  'bd8471f8ab6a': 'talk', // Landratte kauft Segelboot (how to start boating)
  'bc6a26581967': 'talk', // Leonard Susskind's The Black Hole War: Solving the information paradox
  '0bf6ecf09683': 'talk', // Living polyamorous with books and people
  '95b87a3959ba': 'talk', // Living polyamorous with books and people
  'b9aaf41da38f': 'talk', // Meeting Real People vs. Consuming Slop: A Decentralized Social Layer f
  'b3ffee1c740f': 'talk', // Megastrukturen und Galaktische Imperien (oder: Wie man eine Dyson-Sphä
  '7b92cd1ed5f0': 'talk', // Netzbremse.de Projektupdate
  'caff8f0edea5': 'talk', // Off-Ramping From Black-Box Fundraising Infrastructure
  '0c403623b2d0': 'talk', // Operational security lessons learned for organizations from the modern
  '111f0a2f92d9': 'talk', // Palantir als Consultingfirma denken
  '2f4aad09c325': 'talk', // Philosophy of Theoretical Physics
  'ff94fa3841f6': 'talk', // Quantencomputing in der Schule: ein Projektkurs am Leibniz Gymnasium D
  '0afe9f934721': 'talk', // Realismus im SF Weltenbau: Was wir aus der Geschichte über die SF-Zuku
  'f2c51a513330': 'talk', // Remembering Kanji and Hangul
  '6944ea0a5dd5': 'talk', // Repressions online and offline in belarusian dictatorship
  'eaad6a71b379': 'talk', // Roger Penrose's The Emperor's New Mind: What if consciousness was not 
  'ab0d023aaa14': 'talk', // Science in Science Fiction II: die reale Wissenschaft von Star Wars un
  '9178c9313020': 'talk', // The Digital Omnibus on Data is going on winter break. Your rights are 
  '67bfd7109106': 'talk', // The Internet is for agents now. All agents are welcome. Humans also. M
  'c77036ed25e7': 'talk', // USB stick to unsigned code: Pwning the Xbox 360 hypervisor from scratc
  'd536a597b3c8': 'talk', // Verdiene Geld, egal wie: Wie aus harmlosen KI-Agenten ganz natürlich e
  '3c1fc177cb5a': 'talk', // Why we need decentralised and democratized DIYHRT in the wake of risin
  'd9b3596c8f41': 'talk', // Wo versteckt sich das Teilchen? Wir suchen dunkle Materie beruflich un
  'c48fdf9fd36f': 'talk', // Zero Knowledge Introduction up to PLONK
  '59ef4ff3d194': 'talk', // Zero-Knowledge über Zero-Knowledge Proofs: Blick auf die mediale Debat
  // games
  '58ea85b12ec9': 'games', // ABC-Schutz Wettrennen / CBRN-Protection Race
  'bce42cf9269c': 'games', // All-Pace-Welcome Run Club
  'cbf6060ead85': 'games', // Antifa-Buzzerquiz
  '31073d4f4d5c': 'games', // B.I.N.G.O.
  '583f125aa625': 'games', // B.I.N.G.O.
  '24302ba52222': 'games', // Bingo & Mate – CADUS 40C3 Edition
  'cd2aed653c83': 'games', // Bingo & Mate – CADUS 40C3 Edition
  '678f09f77574': 'games', // Bingo & Mate – CADUS 40C3 Edition
  '78570f99e0e7': 'games', // Blood on the Clocktower
  '4cead304f971': 'games', // Blood On The Clocktower - Trouble Brewing
  '70760f32451a': 'games', // Boardgame Go - Interactive Experiencing
  '90e706844444': 'games', // c3fitti
  '3a9bfe02d884': 'games', // c3rp pen&paper night
  '4514e5d5e635': 'games', // Future invaders card game session
  'b85dd9359b41': 'games', // H.I.T.S.T.E.R.
  '21a7c84febff': 'games', // H.I.T.S.T.E.R.
  '6f467227dea2': 'games', // Illegal Boardgames - Provopoli - Wem gehört die Stadt?
  'f0217e5c0377': 'games', // Let's Play every single Wiki/OSM-Game together
  '52d0fa49b3d7': 'games', // Outdoors Workout: Let's sport together! Day 1
  'e208222bbdca': 'games', // Outdoors Workout: Let's sport together! Day 2
  '0a106f19886d': 'games', // Outdoors Workout: Let's sport together! Day 3
  '6b40becc53b3': 'games', // Pen&Paper für Eltern&Kinder
  '1448df35227c': 'games', // Shitty Robot Battle
  'b76fd82ab55c': 'games', // Skat lernen
  '9062413355ea': 'games', // Twilight Imperium Board Game Meetup
  'e8895e80a0c3': 'games', // USB Type C(ursed) - Ein Quiz über USB
  'd3b5833fa493': 'games', // Wer fragt, gewinnt! - Das IFG-Jeopardy
  'e7ea022dce8e': 'games', // Wer normiert denn sowas? Das Quizduell zur DIN 6779
  '18e3fdfcb021': 'games', // Zocking Around the Christmas Tree
  // other
  '2c873e8ef65e': 'other', // (canceled)
  '03f27eaf7868': 'other', // (moved event)
  'd0bd2d0f5eb8': 'other', // 420 Preparations - Day1
  '5d0af5f48e86': 'other', // 420 Preparations - Day2
  '61b7f12b5286': 'other', // 420 Preparations - Day3
  '1f27dd85db31': 'other', // 420 Preparations - Day4
  'c4e09ef3a233': 'other', // ava petting booth
  'a952c816f5a5': 'other', // Blåhaj Gifting Circle
  '0198eba68bb0': 'other', // Digital Independence Day: Key-Signing-Party
  '6dd31dfc1ccf': 'other', // disclosure@ccc
  '4f2980e4e9fc': 'other', // Fairydust-Türöffner-Tag (Tour 1)
  'f8086b694d4a': 'other', // Fairydust-Türöffner-Tag (Tour 2)
  '438958e5e064': 'other', // Fairydust-Türöffner-Tag (Tour 3)
  '826bb99d0943': 'other', // Fursuitwalk I
  'a5c6ba862892': 'other', // Hackathon #00(c)3
  'b8df87481c1b': 'other', // Hackers Through The Ages - The Past, The Present and The Future (Previ
  '5c963dbbd885': 'other', // Meowing session
  '72c34d81da2a': 'other', // Movie evening: “Ada & Zangemann - A Tale of Software, Skateboards, and
  '39051cf37c8d': 'other', // Party der Digitalen Gesellschaft Schweiz
  '82d99e024dc0': 'other', // Recht auf Stadt/Care 4 City
  'b46831fcbb77': 'other', // Rosin Pressing Session
  '89acf789760d': 'other', // Rubber Walk
  'de8c963ba2ea': 'other', // Stories from the PGOM LD AD LD CD
  '62844365fdae': 'other', // Stream: 40C3 Closing Ceremony
  'cb95b329023d': 'other', // Stummfilmabend "Das Cabinet des Dr. Caligari"
  '786d22ce19e9': 'other', // Ukraine Solidarity - Input & Auction
  '0193423b8aa7': 'other', // US Amateur Radio Exam
  'f160e7c5444f': 'other', // Watchalong: Mori Calliope Concert
  '8b1782c0aafb': 'other', // Wie ist es blind zu sein?
  'c596e3f6608b': 'other', // Wie ist es blind zu sein?
  '38e4cc1ee5aa': 'other', // Wie ist es blind zu sein?
  '4153afdd6bf9': 'other', // Wie ist es blind zu sein?
};
