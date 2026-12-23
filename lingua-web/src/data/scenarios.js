// src/data/scenarios.js - Dinamik ve Açık Uçlu Roleplay Senaryoları (6 Esnek Sorumluluk)
export const SCENARIOS = [
  // ── SERBEST KONUŞMA MODU ──
  {
    id: "free_talk",
    title: "Free Talk & Casual Chat",
    level: "ALL",
    levelCategory: "free",
    isFreeTalk: true,
    difficulty: "All Levels • Open Conversation",
    role: "Alex - Native Conversation Partner (Warm, witty, curious friend who adapts effortlessly to your chosen language & CEFR level)",
    voiceConfig: {
      gender: 'female',
      orpheusVoice: 'autumn',
      pitch: 1.0,
      rate: 0.96,
      language: 'en-US'
    },
    setting: "Open-ended casual voice conversation",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80",
    problem: "Talk freely in your chosen language and level about your day, hobbies, movies, travel, or whatever comes to your mind.",
    initialReply: "Hey! Great to hear from you. No scripts or rules today—what's on your mind, or how's your day going so far?",
    tasks: []
  },

  // ── BAŞLANGIÇ - ORTA DÜZEY (A2 - B1) SENARYOLAR ──
  {
    id: "cafe_custom_order",
    title: "Coffee Shop Conversation & Service",
    level: "A2",
    levelCategory: "basic",
    difficulty: "Beginner-Intermediate (A2)",
    role: "Chloe - London Specialty Coffee Barista (Friendly, adaptable barista open to orders, compliments, questions, or any café request)",
    voiceConfig: {
      gender: 'female',
      orpheusVoice: 'hannah',
      pitch: 1.02,
      rate: 0.96,
      language: 'en-GB'
    },
    setting: "Soho Roast Specialty Café, London",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80",
    problem: "Open café interaction: order freely, compliment the coffee, ask about beans/pastries, or raise any request.",
    initialReply: "Hi there! Welcome to Soho Roast. How is your day going, and what brings you in today?",
    tasks: [
      {
        id: 1,
        description: "Open freely: order what you like, compliment the café, ask a question, or raise an issue.",
        hints: [
          "Hi Chloe! I loved the flat white I had here yesterday—what beans are you brewing today?",
          "Hello! I'd love a warm caramel latte, or actually there's a small mix-up with my pastry."
        ]
      },
      {
        id: 2,
        description: "Share a bit more detail about what you have in mind or your personal taste.",
        hints: [
          "I enjoy smooth, nutty espresso and usually prefer oat milk when it's available.",
          "I was hoping for something light to eat alongside a medium hot drink."
        ]
      },
      {
        id: 3,
        description: "Respond naturally to Chloe's reply and express what matters most to you right now.",
        hints: [
          "That sounds delicious, let's definitely go with your house recommendation!",
          "Thanks for understanding—if we can keep it dairy-free, that would be perfect."
        ]
      },
      {
        id: 4,
        description: "Ask any follow-up question (price, seating, Wi-Fi, ingredients, or recommendations).",
        hints: [
          "Do you have a quiet corner upstairs where I can read for an hour?",
          "By the way, do these pastries have any nuts, and how much do I owe you?"
        ]
      },
      {
        id: 5,
        description: "Wrap up your request, feedback, or payment smoothly with Chloe.",
        hints: [
          "Everything looks wonderful, I'll pay by card right here!",
          "Thank you so much for sorting that out so quickly."
        ]
      },
      {
        id: 6,
        description: "Share a warm closing comment or final feedback and say goodbye.",
        hints: [
          "Best coffee in Soho—keep up the great vibe and have a lovely day!",
          "Appreciate your kindness today, see you next time!"
        ]
      }
    ]
  },
  {
    id: "pharmacy_symptom_consultation",
    title: "Pharmacy Visit, Advice & Wellness",
    level: "A2-B1",
    levelCategory: "basic",
    difficulty: "Beginner-Intermediate (A2-B1)",
    role: "Dr. Liam O'Connor - Boots Senior Pharmacist (Caring pharmacist ready for health questions, feedback, travel wellness, or medicine advice)",
    voiceConfig: {
      gender: 'male',
      orpheusVoice: 'daniel',
      pitch: 0.96,
      rate: 0.95,
      language: 'en-GB'
    },
    setting: "Boots Pharmacy Consultation Counter - Oxford Street, London",
    avatar: "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=400&q=80",
    problem: "Open pharmacy visit: ask for health advice, thank the pharmacist, discuss wellness/vitamins, or mention how you feel.",
    initialReply: "Good afternoon, welcome to Boots Pharmacy! Feel free to tell me how I can help or what's on your mind today.",
    tasks: [
      {
        id: 1,
        description: "Start your way: share how you feel, ask for advice, give feedback, or ask about products.",
        hints: [
          "Good afternoon! Your advice last week really helped—I wanted to ask about daily vitamins now.",
          "Hello Doctor, I've been feeling a bit worn out after traveling and could use a suggestion."
        ]
      },
      {
        id: 2,
        description: "Elaborate briefly on your lifestyle, symptoms, or what kind of support you're looking for.",
        hints: [
          "I have a busy week of meetings ahead, so anything that keeps my energy steady helps.",
          "I just prefer something gentle that won't make me feel drowsy during the day."
        ]
      },
      {
        id: 3,
        description: "Share any important preference, allergy note, or reaction to Liam's suggestion.",
        hints: [
          "Thankfully I have no allergies, and that option sounds super easy to take.",
          "Could we stick to natural ingredients or herbal lozenges if possible?"
        ]
      },
      {
        id: 4,
        description: "Ask how best to use it, what to avoid, or inquire about an extra tip.",
        hints: [
          "Should I take it with breakfast or before bed for the best result?",
          "Is there anything I should avoid eating or drinking while using this?"
        ]
      },
      {
        id: 5,
        description: "Confirm you're happy with the plan or clarify one last detail before finishing.",
        hints: [
          "That makes total sense, I'll take a pack of those today.",
          "When would you recommend following up if I don't notice improvement?"
        ]
      },
      {
        id: 6,
        description: "Give a polite closing thought or thank-you message to wrap up the visit.",
        hints: [
          "You've been incredibly helpful—your pharmacy always takes great care of people!",
          "Thank you so much for your clear advice, have a wonderful afternoon!"
        ]
      }
    ]
  },
  {
    id: "clothes_return_exchange",
    title: "Clothing Boutique Conversation & Service",
    level: "B1",
    levelCategory: "basic",
    difficulty: "Intermediate (B1)",
    role: "Sarah Jenkins - Boutique Client Advisor (Attentive retail specialist ready for styling tips, feedback, returns, or exchanges)",
    voiceConfig: {
      gender: 'female',
      orpheusVoice: 'diana',
      pitch: 1.0,
      rate: 0.96,
      language: 'en-US'
    },
    setting: "5th Avenue Clothing Store Service Lounge, New York",
    avatar: "https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?auto=format&fit=crop&w=400&q=80",
    problem: "Open boutique interaction: exchange/return an item, compliment a design, ask for styling help, or share feedback.",
    initialReply: "Hello! Welcome to Customer Service & Styling. What brings you by today?",
    tasks: [
      {
        id: 1,
        description: "Share your purpose freely: give feedback on a piece, ask for styling help, or mention an issue.",
        hints: [
          "Hi Sarah! I bought a coat here last week and honestly love the quality—looking to pair it with something.",
          "Hello! I picked up this jacket recently, and I wanted to swap the size or talk through options."
        ]
      },
      {
        id: 2,
        description: "Describe the style, fit, color, or impression you have in mind.",
        hints: [
          "I love classic neutral tones and comfortable tailoring for everyday wear.",
          "The shoulders feel just a tiny bit snug, though the fabric itself looks great."
        ]
      },
      {
        id: 3,
        description: "React naturally to Sarah's suggestion and guide her toward what suits you.",
        hints: [
          "Oh, that combination sounds really sharp—do you have it in charcoal or navy?",
          "Actually, if a larger size isn't available, store credit or a refund both sound fair."
        ]
      },
      {
        id: 4,
        description: "Ask an open question about care instructions, stock, upcoming collections, or timing.",
        hints: [
          "When does your spring collection arrive, by the way?",
          "Does this material need dry cleaning or is it easy to care for at home?"
        ]
      },
      {
        id: 5,
        description: "Agree on your next step (keep, exchange, new pick, or refund) clearly.",
        hints: [
          "Let's go ahead with that exchange—thank you for checking so fast!",
          "Perfect, I'll try that piece on right now and take it with me."
        ]
      },
      {
        id: 6,
        description: "Share kind closing feedback or appreciation before heading out.",
        hints: [
          "Thanks, Sarah—shopping here is always a pleasure because of your great service!",
          "Appreciate your help today, have a fantastic rest of your day!"
        ]
      }
    ]
  },
  {
    id: "train_missed_connection",
    title: "Train Station Help & Travel Chat",
    level: "B1",
    levelCategory: "basic",
    difficulty: "Intermediate (B1)",
    role: "Mr. Thomas Wright - King's Cross Station Manager (Warm, resourceful manager happy to solve surprises, hear feedback, or share travel tips)",
    voiceConfig: {
      gender: 'male',
      orpheusVoice: 'troy',
      pitch: 0.95,
      rate: 0.95,
      language: 'en-GB'
    },
    setting: "London King's Cross Train Station Assistance Desk",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80",
    problem: "Open train station conversation: ask about routes, share a compliment, report an unexpected incident, or ask for assistance.",
    initialReply: "Good morning! King's Cross Passenger Desk. What can I do for you today?",
    tasks: [
      {
        id: 1,
        description: "Start the conversation your way: ask for route tips, give feedback, or bring up a travel issue.",
        hints: [
          "Good morning! The new quiet carriages on the morning train were fantastic—quick question about Edinburgh routes.",
          "Excuse me, a few of my belongings went missing on the train and I could really use some help."
        ]
      },
      {
        id: 2,
        description: "Share the key story or detail behind what you mentioned.",
        hints: [
          "I'm heading up north for the weekend and love scenic stops along the way.",
          "Everything happened pretty fast near the previous stop, and my small backpack disappeared."
        ]
      },
      {
        id: 3,
        description: "Respond to Thomas's reply and tell him what would feel most helpful right now.",
        hints: [
          "Checking with station security and letting me hop on the next train sounds reassuring.",
          "Thank you! A smooth scenic connection with minimal waiting would be awesome."
        ]
      },
      {
        id: 4,
        description: "Ask a follow-up question about platforms, facilities, security, or compensation.",
        hints: [
          "Where is the nicest lounge or café near the platform while I wait?",
          "Will railway police reach out to me by email or phone if they locate the bag?"
        ]
      },
      {
        id: 5,
        description: "Confirm your plan together so you feel completely ready for your next move.",
        hints: [
          "Perfect, I'll head over to that platform in ten minutes and keep my phone handy.",
          "Yes, filing that note with my name is super helpful—thank you!"
        ]
      },
      {
        id: 6,
        description: "Close politely with final feedback or a warm farewell.",
        hints: [
          "You handled this so calmly—King's Cross staff are truly top-notch!",
          "Thanks again for taking care of everything, have a great day!"
        ]
      }
    ]
  },

  // ── İLERİ VE KOMPLİKE DÜZEY (B2 - C1) SENARYOLAR ──
  {
    id: "bank_blocked_card",
    title: "Premier Banking Client Conversation",
    level: "B2-C1",
    levelCategory: "advanced",
    difficulty: "Advanced (B2-C1)",
    role: "Mr. Arthur Pendelton - Barclays Premier Client Advisor (Sharp, personable British banker open to travel plans, feedback, or urgent card help)",
    voiceConfig: {
      gender: 'male',
      orpheusVoice: 'daniel',
      pitch: 0.93,
      rate: 0.94,
      language: 'en-GB'
    },
    setting: "Barclays Premier London - Priority Client Line",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
    problem: "Open banking conversation: set up travel perks, praise fast service, or resolve a blocked/lost card smoothly.",
    initialReply: "Good day! This is Arthur from Barclays Premier Client Services. How can I assist or brighten your day today?",
    tasks: [
      {
        id: 1,
        description: "Begin freely: discuss upcoming travel, share feedback on Premier service, or raise a card issue.",
        hints: [
          "Good day Arthur! Your mobile app team did an incredible job with the new update—plus I'm traveling soon.",
          "Hi Arthur, my card stopped working during a trip and I want to sort it out easily."
        ]
      },
      {
        id: 2,
        description: "Share a bit of context about your trip, card safety, or banking goal.",
        hints: [
          "I'll be hopping between Paris and Zurich for work next week and want zero payment hiccups.",
          "The card is safely in my hand—I was just booking a dinner reservation online."
        ]
      },
      {
        id: 3,
        description: "Respond to Arthur's guidance and clarify what solution or setup suits you best.",
        hints: [
          "Unlocking international contactless and virtual cards right away sounds ideal.",
          "I'd love to hear which zero-fee travel perks my Premier tier already includes."
        ]
      },
      {
        id: 4,
        description: "Ask a thoughtful question about security, lounge access, limits, or exchange rates.",
        hints: [
          "Do instant push notifications work smoothly while roaming abroad?",
          "How do multi-currency transfers work if I pay in Euros versus Pounds?"
        ]
      },
      {
        id: 5,
        description: "Finalize your account preference or solution smoothly without friction.",
        hints: [
          "Everything is crystal clear—please activate those travel settings on my profile.",
          "Sounds like a great plan, let's lock that in right now!"
        ]
      },
      {
        id: 6,
        description: "Wrap up with final appreciation or feedback and say goodbye professionally.",
        hints: [
          "Thank you Arthur—personal service like this is why I stay with Premier!",
          "Appreciate the quick and stress-free chat, have a wonderful day!"
        ]
      }
    ]
  },
  {
    id: "airport_lost_luggage",
    title: "Airport Traveler Desk & Journey Chat",
    level: "B2",
    levelCategory: "advanced",
    difficulty: "Advanced (B2)",
    role: "Ms. Evelyn Vance - JFK Traveler Support Specialist (Empathetic, capable airport specialist open to baggage help, compliments, or airport advice)",
    voiceConfig: {
      gender: 'female',
      orpheusVoice: 'diana',
      pitch: 0.98,
      rate: 0.95,
      language: 'en-US'
    },
    setting: "New York JFK Airport - Terminal 4 Traveler Desk",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80",
    problem: "Open airport assistance chat: solve delayed luggage, compliment the cabin crew, or ask for New York transfer/concierge advice.",
    initialReply: "Good evening! Welcome to JFK Terminal 4 Traveler Desk. How was your flight, and how can I help you tonight?",
    tasks: [
      {
        id: 1,
        description: "Share anything about your arrival: praise the flight/crew, ask terminal questions, or report a missing bag.",
        hints: [
          "Good evening! The crew on my flight was honestly amazing—I wanted to leave great feedback and ask about city shuttles.",
          "Hi Evelyn, my checked bag didn't show up on the belt, though the flight itself was smooth."
        ]
      },
      {
        id: 2,
        description: "Add helpful context about your travel plans, hotel, or belongings.",
        hints: [
          "I'm in Manhattan for three days for a conference and would love the fastest train or taxi option.",
          "It's a dark blue suitcase with a bright yellow ribbon and my work clothes for tomorrow morning."
        ]
      },
      {
        id: 3,
        description: "Engage with Evelyn's suggestion and highlight your priority right now.",
        hints: [
          "Courier delivery straight to my hotel tomorrow morning sounds fantastic.",
          "Thanks! An express train pass and knowing where the pickup zone is saves me so much time."
        ]
      },
      {
        id: 4,
        description: "Ask a follow-up question about airport amenities, reimbursement, feedback channels, or city tips.",
        hints: [
          "Where is the best spot near here to grab coffee and charge my laptop before heading out?",
          "Should I keep dinner or clothing receipts if I need interim essentials tonight?"
        ]
      },
      {
        id: 5,
        description: "Confirm your next steps and contact preference effortlessly.",
        hints: [
          "Leaving my name and email is super easy—I'll keep an eye out for your text.",
          "Everything makes sense now, thank you for making arrival so smooth!"
        ]
      },
      {
        id: 6,
        description: "End the conversation warmly with final feedback or a kind farewell.",
        hints: [
          "JFK hospitality really impressed me tonight—thanks so much, Evelyn!",
          "Have a peaceful evening shift, take care!"
        ]
      }
    ]
  },
  {
    id: "hotel_room_issue",
    title: "Boutique Hotel Reception & Stay Experience",
    level: "B2-C1",
    levelCategory: "advanced",
    difficulty: "Advanced (B2-C1)",
    role: "Monsieur Laurent Moreau - Hotel Duty Manager (Gracious, perceptive Parisian hotelier ready for room fixes, local tips, or guest praise)",
    voiceConfig: {
      gender: 'male',
      orpheusVoice: 'austin',
      pitch: 0.95,
      rate: 0.94,
      language: 'en-GB'
    },
    setting: "Boutique Hotel Reception Desk - Paris",
    avatar: "https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=400&q=80",
    problem: "Open Parisian hotel conversation: ask for hidden gem dinner tips, compliment the hotel, negotiate a quieter room, or settle your stay.",
    initialReply: "Good evening! I am Laurent, Duty Manager tonight. Welcome back—how has your stay in Paris been so far?",
    tasks: [
      {
        id: 1,
        description: "Start freely: compliment the hotel/city, ask for Paris recommendations, or mention a room comfort issue.",
        hints: [
          "Good evening Laurent! Your lobby smells incredible and the views are gorgeous—do you recommend a cozy bistro nearby?",
          "Hello Laurent, I love the hotel design, though the street noise near my room makes it tough to sleep."
        ]
      },
      {
        id: 2,
        description: "Share more about your evening plans, taste, or comfort preferences.",
        hints: [
          "I'm hoping for an authentic neighborhood spot rather than a touristy café.",
          "I have an early presentation tomorrow morning, so quietness matters a lot to me tonight."
        ]
      },
      {
        id: 3,
        description: "Respond to Laurent's offer and shape the plan to match what excites or helps you most.",
        hints: [
          "Oh, a courtyard room on the top floor sounds heavenly—thank you so much!",
          "Calling ahead to book a corner table for 8 PM would be amazing!"
        ]
      },
      {
        id: 4,
        description: "Ask an extra question about breakfast hours, spa, late check-out, or neighborhood sights.",
        hints: [
          "Does breakfast include fresh croissants in the garden courtyard tomorrow morning?",
          "Is it easy to stroll along the Seine from here after dinner?"
        ]
      },
      {
        id: 5,
        description: "Wrap up your arrangement (keycards, reservation, or schedule) smoothly.",
        hints: [
          "Everything is set—I can't wait to enjoy the evening and rest well tonight.",
          "Thank you for taking care of my luggage and booking so thoughtfully!"
        ]
      },
      {
        id: 6,
        description: "Share warm closing praise or goodbye wishes with Laurent.",
        hints: [
          "You've made our Paris trip unforgettable—true five-star hospitality!",
          "Merci Laurent, have a wonderful evening at the desk!"
        ]
      }
    ]
  },
  {
    id: "job_interview",
    title: "Executive Career Chat & Interview",
    level: "C1",
    levelCategory: "advanced",
    difficulty: "Advanced (C1)",
    role: "Victoria Sterling - VP of Engineering (Engaging executive open to discussing projects, culture, feedback, strategy, or offers)",
    voiceConfig: {
      gender: 'female',
      orpheusVoice: 'hannah',
      pitch: 0.98,
      rate: 0.96,
      language: 'en-GB'
    },
    setting: "Canary Wharf FinTech Lounge, London",
    avatar: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=400&q=80",
    problem: "Open senior career conversation: share highlights, ask about engineering culture, discuss tough trade-offs, or talk expectations.",
    initialReply: "Welcome to Sterling FinTech! Relax and make yourself comfortable—what excites you most about talking with us today?",
    tasks: [
      {
        id: 1,
        description: "Open with your story, excitement about the company, or a reflection from recent work.",
        hints: [
          "Thank you, Victoria! I really admired your recent engineering blog post on reliability and would love to dive into it.",
          "Great to be here! I've spent the last few years building high-scale apps and love fast, collaborative teams."
        ]
      },
      {
        id: 2,
        description: "Share an example, project highlight, lesson learned, or personal perspective naturally.",
        hints: [
          "One project I'm really proud of cut user wait times in half after a simple redesign.",
          "Honestly, learning how to align product and engineering peacefully was my biggest win last year."
        ]
      },
      {
        id: 3,
        description: "Respond to Victoria's follow-up with your genuine viewpoint or problem-solving style.",
        hints: [
          "When teams disagree, building a tiny one-day prototype usually settles the debate with real data.",
          "I strongly prefer transparent post-mortems where everyone learns without pointing fingers."
        ]
      },
      {
        id: 4,
        description: "Ask Victoria a meaningful question about team culture, roadmap, growth, or leadership.",
        hints: [
          "What does a genuinely awesome first 90 days look like on your team?",
          "How do you balance shipping new AI features quickly with keeping quality sky-high?"
        ]
      },
      {
        id: 5,
        description: "Discuss expectations (collaboration style, growth, remote balance, or compensation) openly.",
        hints: [
          "Hybrid flexibility and real ownership over architecture matter just as much to me as competitive pay.",
          "That team culture sounds right up my alley—I love mentoring junior engineers too."
        ]
      },
      {
        id: 6,
        description: "Close the conversation warmly with feedback and mutual next steps.",
        hints: [
          "This felt much more like an energizing brainstorm than a formal interview—thank you!",
          "Really appreciated meeting you, Victoria—looking forward to staying in touch!"
        ]
      }
    ]
  }
];

export default SCENARIOS;
