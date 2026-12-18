// AI Viral Content Strategy Engine, High-Conversion Script Generator, Performance Analyzer & Attribution Engine
// Preserves factual honesty: never invents clients, guarantees, or unavailable Meta Insights numbers.
import { askJson } from './llm.js';
import { CREATIVE_STYLES } from './reel.js';

export const SERVICES = [
  'AI Business Automation',
  'WhatsApp AI Automation',
  'AI Voice Agents',
  'CRM and Lead Management',
  'AI Marketing Automation',
  'Clinic Growth Solutions',
  'Business Process Automation',
  'AI Visibility and Digital Growth Solutions',
  'Complete AI Growth Solutions',
  'Lead Capture & Follow-up Automation',
  'AI Visibility & Local Discovery',
  'CRM & Workflow Automation',
  'Custom AI Software'
];

export const CREATIVE_FRAMEWORKS = [
  { id: 'pas', name: 'Problem – Agitation – Solution', goal: 'Expose daily operational friction and show a clear automated workflow fix.' },
  { id: 'curiosity_hook', name: 'Curiosity-Driven Hook', goal: 'Open an unexpected diagnostic gap that makes founders stop and watch the breakdown.' },
  { id: 'educational_story', name: 'Educational Storytelling', goal: 'Walk through one realistic business scenario step-by-step with practical clarity.' },
  { id: 'owner_mistakes', name: 'Mistakes Business Owners Make', goal: 'Highlight common enquiry leakage habits without blaming the owner.' },
  { id: 'before_after', name: 'Before-and-After Scenario', goal: 'Contrast scattered manual handling against structured AI-assisted response flow.' },
  { id: 'product_demo', name: 'Product Demonstration', goal: 'Show the actual WhatsApp/Voice/CRM sequence live on realistic sample screens.' },
  { id: 'case_study', name: 'Workflow Case Study', goal: 'Illustrate a grounded Pune clinic/SMB rollout blueprint (sample workflow only unless verified).' },
  { id: 'objection_handling', name: 'Objection Handling', goal: 'Address doubts around cost, complexity, or losing personal human touch.' },
  { id: 'expert_insight', name: 'Expert Insight', goal: 'Share a sharp industry observation about local buyer speed-to-lead in India.' },
  { id: 'direct_offer', name: 'Direct-Response Offer', goal: 'Deliver a crisp value diagnosis and invite a free 30-minute enquiry audit.' }
];

export const CONVERSION_GOALS = [
  { id: 'instagram_dm', label: 'Instagram DM Enquiry', keyword: 'GROWTH', cta: 'DM GROWTH for a custom workflow map' },
  { id: 'whatsapp_enquiry', label: 'WhatsApp Conversation', keyword: 'WHATSAPP', cta: 'DM WHATSAPP to test the automated flow' },
  { id: 'free_audit', label: 'Free Business Audit', keyword: 'AUDIT', cta: 'DM AUDIT for a free 30-min enquiry audit' },
  { id: 'product_demo', label: 'Product Demo', keyword: 'DEMO', cta: 'DM DEMO to see the live system walkthrough' },
  { id: 'appointment_booking', label: 'Appointment Booking', keyword: 'BOOK', cta: 'DM BOOK to automate patient/client slots' },
  { id: 'consultation', label: 'Strategy Consultation', keyword: 'PLAN', cta: 'DM PLAN for a tailored Pune growth roadmap' }
];

export const STYLE_IDS = Object.keys(CREATIVE_STYLES);

const trim = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const INDUSTRY_PROFILES = {
  dental: {
    match: /dental|dentist|orthodont/i,
    audience: 'Dental clinic owners and practice managers',
    painPoints: [
      'Patients calling during chair-side procedures go unanswered and book nearby clinics',
      'Six-month dental hygiene and aligner check-up recalls sit forgotten in registers',
      'Instagram/Google DMs asking for root canal or aligner pricing wait hours for a reply'
    ],
    objections: ['Will automated WhatsApp feel robotic to patients?', 'Our receptionist already manages calls when free.'],
    competitors: 'Large dental chains running dedicated call centers while solo clinics rely on manual registers.',
    recommendedStyle: 'clinic_authority'
  },
  derma: {
    match: /derma|skin|hair|aesthetic|cosmet/i,
    audience: 'Dermatology and skin clinic founders',
    painPoints: [
      'High-intent evening Instagram enquiries about laser/skin treatments go cold before morning',
      'Reception spends hours answering repeated fee & clinic-timing messages manually',
      'Consultation no-shows waste prime doctor slot hours without automated reminders'
    ],
    objections: ['Treatment pricing varies per skin assessment.', 'Patients prefer talking to a doctor coordinator.'],
    competitors: 'Aggregators and aesthetic chains replying in under 60 seconds via WhatsApp.',
    recommendedStyle: 'whatsapp_live'
  },
  health: {
    match: /health|clinic|hospital|diagnostic|physio|medical/i,
    audience: 'Healthcare founders and clinic administrators',
    painPoints: [
      'Missed OPD calls and delayed lab-report updates frustrate patients',
      'Enquiries split across phone, Google Business, Instagram and WhatsApp never reach one CRM',
      'Follow-up consultations slip when front-desk staff is overwhelmed'
    ],
    objections: ['Will our existing staff need heavy technical training?'],
    competitors: 'Multi-specialty clinics with centralized booking and automated reminders.',
    recommendedStyle: 'missed_call_rescue'
  },
  smb: {
    match: /.*/,
    audience: 'SMB founders, service directors and local business owners',
    painPoints: [
      'Paid ads and Instagram reels bring enquiries, but slow responses let prospects cool down',
      'Sales follow-ups get lost inside personal WhatsApp chats and spreadsheets',
      'Owners spend hours repeating basic service details instead of closing high-value deals'
    ],
    objections: ['Can this integrate with our current WhatsApp number and team?', 'What if our sales process is unique?'],
    competitors: 'Fast-moving competitors responding immediately on WhatsApp and tracking every deal in a CRM.',
    recommendedStyle: 'crm_pipeline'
  }
};

function profileFor(industry = '') {
  if (INDUSTRY_PROFILES.dental.match.test(industry)) return { key: 'dental', ...INDUSTRY_PROFILES.dental };
  if (INDUSTRY_PROFILES.derma.match.test(industry)) return { key: 'derma', ...INDUSTRY_PROFILES.derma };
  if (INDUSTRY_PROFILES.health.match.test(industry)) return { key: 'health', ...INDUSTRY_PROFILES.health };
  return { key: 'smb', ...INDUSTRY_PROFILES.smb };
}

export function buildOptimizationContext(posts = [], events = []) {
  const recentHooks = posts.slice(-14).map(p => p.hook).filter(Boolean);
  const recentFrameworks = posts.slice(-8).map(p => p.framework).filter(Boolean);
  const frameworkStats = new Map();
  const ctaStats = new Map();

  for (const p of posts) {
    const fw = p.framework || 'pas';
    const cta = p.dmKeyword || 'GROWTH';
    const relEvents = events.filter(e => e.postId === p.id);
    const leads = relEvents.filter(e => ['dm_received', 'qualified_enquiry', 'demo_booked', 'client_won'].includes(e.type)).length;
    const rev = relEvents.filter(e => e.type === 'client_won').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const fwCur = frameworkStats.get(fw) || { posts: 0, leads: 0, rev: 0 };
    fwCur.posts += 1; fwCur.leads += leads; fwCur.rev += rev;
    frameworkStats.set(fw, fwCur);

    const ctaCur = ctaStats.get(cta) || { posts: 0, leads: 0, rev: 0 };
    ctaCur.posts += 1; ctaCur.leads += leads; ctaCur.rev += rev;
    ctaStats.set(cta, ctaCur);
  }

  const bestFramework = [...frameworkStats.entries()].sort((a, b) => (b[1].rev - a[1].rev) || (b[1].leads - a[1].leads))[0]?.[0] || '';
  const bestCta = [...ctaStats.entries()].sort((a, b) => (b[1].rev - a[1].rev) || (b[1].leads - a[1].leads))[0]?.[0] || '';

  return {
    recentHooks,
    recentFrameworks,
    bestFramework,
    bestCta,
    totalPosts: posts.length,
    totalConversionEvents: events.length
  };
}

export async function analyzeStrategy(input = {}, posts = [], events = []) {
  const industry = trim(input.industry, 120) || 'Dental Clinics';
  const service = SERVICES.includes(input.service) ? input.service : 'WhatsApp AI Automation';
  const location = trim(input.location, 100) || 'Pune, Maharashtra, India';
  const conversionGoalId = CONVERSION_GOALS.some(g => g.id === input.conversionGoal) ? input.conversionGoal : 'instagram_dm';
  const profile = profileFor(industry);
  const opt = buildOptimizationContext(posts, events);

  const ai = await askJson(
    `You are a Principal Revenue & Content Strategist at ShrikantAI Innovations Pune. Analyze the buyer before writing any Reel.
Never invent clients, statistics, or guarantees. Never repeat hooks in recentHooks.
Return JSON only:
{
  "targetAudience": "specific buyer persona",
  "purchasingIntent": "what triggers them to buy AI automation now",
  "painPoints": ["3 specific daily operational pains"],
  "commonObjections": ["2-3 realistic founder objections"],
  "competitorPositioning": "how faster competitors win enquiries in this market",
  "acquisitionOpportunity": "practical AI workflow wedge ShrikantAI can deploy first",
  "recommendedFrameworks": ["3 framework IDs from pas,curiosity_hook,educational_story,owner_mistakes,before_after,product_demo,case_study,objection_handling,expert_insight,direct_offer"],
  "recommendedCreativeStyle": "clinic_authority|whatsapp_live|missed_call_rescue|crm_pipeline|executive_kinetic",
  "angleIdeas": [{"framework":"pas","hook":"specific non-generic hook","angle":"why this drives DM/WhatsApp action","sceneFocus":"what visual proof to show"}]
}`,
    JSON.stringify({ industry, service, location, conversionGoal: conversionGoalId, optimizationMemory: opt })
  );

  const d = ai?.data;
  if (d && Array.isArray(d.painPoints) && d.painPoints.length >= 2) {
    return {
      source: `ai (${ai.provider})`,
      industry,
      service,
      location,
      conversionGoal: conversionGoalId,
      targetAudience: trim(d.targetAudience, 180) || profile.audience,
      purchasingIntent: trim(d.purchasingIntent, 260) || `Business owners losing qualified leads due to slow WhatsApp or call follow-ups.`,
      painPoints: d.painPoints.slice(0, 4).map(x => trim(x, 220)).filter(Boolean),
      commonObjections: (Array.isArray(d.commonObjections) ? d.commonObjections : profile.objections).slice(0, 3).map(x => trim(x, 200)),
      competitorPositioning: trim(d.competitorPositioning, 260) || profile.competitors,
      acquisitionOpportunity: trim(d.acquisitionOpportunity, 260) || `Deploy ${service} so every Instagram DM and missed call receives a structured qualification reply within seconds.`,
      recommendedFrameworks: (Array.isArray(d.recommendedFrameworks) ? d.recommendedFrameworks : ['pas', 'product_demo', 'before_after']).slice(0, 3),
      recommendedCreativeStyle: STYLE_IDS.includes(d.recommendedCreativeStyle) ? d.recommendedCreativeStyle : profile.recommendedStyle,
      angleIdeas: Array.isArray(d.angleIdeas) ? d.angleIdeas.slice(0, 4).map(a => ({
        framework: trim(a?.framework, 40) || 'pas',
        hook: trim(a?.hook, 140),
        angle: trim(a?.angle, 220),
        sceneFocus: trim(a?.sceneFocus, 180)
      })).filter(a => a.hook) : []
    };
  }

  return {
    source: 'strategy_rules',
    industry,
    service,
    location,
    conversionGoal: conversionGoalId,
    targetAudience: trim(input.audience, 160) || profile.audience,
    purchasingIntent: `High urgency when ad clicks, missed calls, or evening Instagram DMs turn cold before staff can follow up.`,
    painPoints: profile.painPoints,
    commonObjections: profile.objections,
    competitorPositioning: profile.competitors,
    acquisitionOpportunity: `Start with ${service} for ${industry} in ${location} — capture every enquiry into CRM and book qualified discovery calls automatically.`,
    recommendedFrameworks: ['pas', 'before_after', 'product_demo'],
    recommendedCreativeStyle: profile.recommendedStyle,
    angleIdeas: [
      { framework: 'pas', hook: `${industry}: Are evening enquiries slipping away?`, angle: 'Expose silent after-hours lead loss and show instant WhatsApp triage.', sceneFocus: 'Missed call log + automated WhatsApp confirmation' },
      { framework: 'before_after', hook: 'Manual registers vs. 10-second AI response', angle: 'Split comparison of manual delay vs. automated booking flow.', sceneFocus: 'Side-by-side manual chaos vs. CRM pipeline' },
      { framework: 'objection_handling', hook: 'Does automation replace your front-desk warmth?', angle: 'Show human-guided handoff after AI collects slot & requirement.', sceneFocus: 'Interactive message preview + calendar sync' }
    ]
  };
}

function buildFallbackScenes({ industry, audience, service, languageCode, framework, creativeStyle, goalObj, usedHooks }) {
  const shortInd = industry.split(',')[0].trim() || 'Clinics & SMBs';
  const variant = usedHooks.length % 3;

  if (languageCode === 'mr-IN') {
    const hooks = {
      pas: [
        `${shortInd}: कॉल मिस झाला तर ग्राहक गेला?`,
        `संध्याकाळी आलेली WhatsApp enquiry सकाळपर्यंत थांबते का?`,
        `${shortInd} मध्ये रोज किती leads नकळत हातातून सुटतात?`
      ],
      before_after: [
        `Manual follow-up विरुद्ध AI Growth Flow`,
        `दोन तासांची वाट पाहणे की ५ सेकंदात उत्तर?`,
        `गोंधळलेला रजिस्टर विरुद्ध स्मार्ट CRM`
      ],
      owner_mistakes: [
        `${shortInd} मालकांची ही १ चूक महागात पडते`,
        `जाहिरातीवर खर्च करता, पण उत्तर उशिरा देता?`,
        `Enquiry आली पण follow-up विसरलात का?`
      ]
    };
    const hookPool = hooks[framework] || hooks.pas;
    const hook = hookPool[variant % hookPool.length];
    return {
      hook,
      hookReason: 'Addresses immediate enquiry leakage familiar to Maharashtra clinic and SMB founders without generic hype.',
      pain: `${shortInd} receive calls and Instagram/WhatsApp enquiries during busy hours or evenings, losing serious buyers when replies take hours.`,
      offer: service,
      scenes: [
        {
          sceneType: 'cinematic_opening',
          onScreenText: hook,
          voiceover: `${shortInd} चालवताना दिवसभरात किती कॉल आणि मेसेज उशिरा उत्तर दिल्यामुळे हातातून जातात?`,
          visual: `${shortInd} reception desk busy while new smartphone enquiry pings arrive`,
          cameraMotion: 'slow_zoom_in',
          transition: 'fade',
          durationSec: 4.0
        },
        {
          sceneType: 'problem_demo',
          onScreenText: 'उशीर म्हणजे थेट ग्राहक नुकसान',
          voiceover: 'आजचा ग्राहक दोन तास वाट पाहत नाही; उत्तर मिळालं नाही की तो लगेच दुसऱ्या पर्यायाकडे वळतो.',
          visual: 'Missed call notification and unread WhatsApp enquiry thread aging over 4 hours',
          cameraMotion: 'pan_up',
          transition: 'smoothleft',
          durationSec: 5.5
        },
        {
          sceneType: 'split_comparison',
          onScreenText: 'जुनी पद्धत विरुद्ध AI सिस्टीम',
          voiceover: 'हाताने नोंदी ठेवण्याऐवजी जर प्रत्येक मेसेजला ५ सेकंदात अचूक आणि विनम्र उत्तर गेलं तर?',
          visual: 'Split screen: manual scattered notes vs. structured ShrikantAI automated flow',
          cameraMotion: 'slow_zoom_in',
          transition: 'slideleft',
          durationSec: 5.5
        },
        {
          sceneType: 'product_ui_demo',
          onScreenText: `${service.split(' ')[0]} आणि WhatsApp AI डेमो`,
          voiceover: 'ShrikantAI चं सिस्टीम ग्राहकाची गरज विचारतं, योग्य वेळ सुचवतं आणि थेट अपॉइंटमेंट बुक करतं.',
          visual: 'Realistic WhatsApp Business interface replying and confirming booking slot (sample data)',
          cameraMotion: 'static_focus',
          transition: 'dissolve',
          durationSec: 6.0
        },
        {
          sceneType: 'infographic_workflow',
          onScreenText: 'प्रत्येक लीड एकाच CRM मध्ये',
          voiceover: 'प्रत्येक कॉल, Instagram DM आणि WhatsApp चॅट थेट तुमच्या CRM मध्ये ट्रॅक होतं, त्यामुळे एकही फॉलो-अप सुटत नाही.',
          visual: '3-step CRM workflow diagram connecting Instagram, WhatsApp, and founder demo calendar',
          cameraMotion: 'slow_zoom_out',
          transition: 'smoothleft',
          durationSec: 5.5
        },
        {
          sceneType: 'cta_ending',
          onScreenText: goalObj.keyword === 'GROWTH' ? 'आजच DM GROWTH करा' : `DM ${goalObj.keyword} करा`,
          voiceover: `तुमच्या व्यवसायासाठी ही सिस्टीम कशी काम करेल हे पाहण्यासाठी आजच ${goalObj.keyword} असा DM करा.`,
          visual: `Editorial dark-navy CTA card displaying ${goalObj.cta}`,
          cameraMotion: 'slow_zoom_in',
          transition: 'fade',
          durationSec: 4.5
        }
      ],
      caption: `${shortInd} साठी प्रत्येक enquiry महत्त्वाची असते — पण व्यस्त वेळेत किंवा रात्री आलेले मेसेज अनेकदा दुर्लक्षित राहतात.\n\nShrikantAI Innovations Pune तुमच्या व्यवसायाच्या गरजेनुसार ${service} तयार करते, जेणेकरून प्रत्येक चौकशीची नोंद राहील आणि पात्र ग्राहकांशी वेळेत संवाद होईल.\n\nतुमच्या व्यवसायात सध्या कोणती enquiry किंवा follow-up प्रक्रिया सुधारण्याची गरज आहे? कमेंट किंवा DM मध्ये तुमचा उद्योग नक्की शेअर करा.`,
      pinnedComment: `तुमच्या ${shortInd} साठी ३ मिनिटांचा workflow नकाशा हवा असल्यास "${goalObj.keyword}" कमेंट किंवा DM करा.`,
      firstDmReply: `नमस्कार! ShrikantAI Innovations Pune मध्ये स्वागत आहे. तुमच्या ${shortInd} मध्ये दररोज साधारण किती enquiries येतात आणि कोणती प्रक्रिया तुम्हाला automate करायची आहे?`,
      followupDm: `नमस्कार, तुमच्या व्यवसायासाठी ${service} चा छोटा प्रॅक्टिकल रोडमॅप तयार आहे. या आठवड्यात २० मिनिटांचा मोफत ऑडिट कॉल ठेवू का?`,
      qualifyingQuestions: [
        'तुमचा व्यवसाय कोणत्या शहरात आणि क्षेत्रात आहे?',
        'दररोज कॉल, WhatsApp किंवा Instagram वरून किती enquiries येतात?',
        'सध्या follow-up साठी कोणती पद्धत वापरता?'
      ]
    };
  }

  if (languageCode === 'hi-IN') {
    const hook = variant === 1
      ? `${shortInd}: शाम की WhatsApp enquiry सुबह तक ठंडी पड़ती है?`
      : `${shortInd} में मिस कॉल मतलब सीधा ग्राहक नुकसान`;
    return {
      hook,
      hookReason: 'Calls out delayed response times that cost Indian SMB and clinic owners ready buyers.',
      pain: `${shortInd} lose interested local buyers when busy front-desk teams reply hours late to calls and DMs.`,
      offer: service,
      scenes: [
        { sceneType: 'cinematic_opening', onScreenText: hook, voiceover: `क्या आपके ${shortInd} में व्यस्त समय पर आने वाले कॉल और व्हाट्सएप मैसेज अनदेखे रह जाते हैं?`, visual: 'Busy clinic reception while mobile enquiry pings arrive', cameraMotion: 'slow_zoom_in', transition: 'fade', durationSec: 4.2 },
        { sceneType: 'problem_demo', onScreenText: 'देरी से जवाब = ग्राहक खोना', voiceover: 'आज का ग्राहक चार घंटे इंतजार नहीं करता, जवाब न मिलने पर वह तुरंत दूसरे विकल्प चुन लेता है।', visual: 'Missed call log and delayed WhatsApp response screen', cameraMotion: 'pan_up', transition: 'smoothleft', durationSec: 5.5 },
        { sceneType: 'split_comparison', onScreenText: 'मैनुअल नोट्स बनाम AI सिस्टम', voiceover: 'बिखरे हुए रजिस्टर के बजाय एक ऐसा सिस्टम लगाएं जो हर पूछताछ को कुछ ही सेकंड में संभाले।', visual: 'Split-screen comparison of manual chaos vs. structured AI pipeline', cameraMotion: 'slow_zoom_in', transition: 'slideleft', durationSec: 5.5 },
        { sceneType: 'product_ui_demo', onScreenText: 'तुरंत व्हाट्सएप और बुकिंग फ्लो', voiceover: 'ShrikantAI का सिस्टम ग्राहक की जरूरत समझता है और सीधे आपके कैलेंडर में डेमो या अपॉइंटमेंट बुक करता है।', visual: 'Interactive WhatsApp agent demo confirming slot (sample data)', cameraMotion: 'static_focus', transition: 'dissolve', durationSec: 6.0 },
        { sceneType: 'infographic_workflow', onScreenText: 'हर लीड एक साफ CRM में', voiceover: 'कॉल, इंस्टाग्राम DM और व्हाट्सएप सब एक डैशबोर्ड में जुड़ते हैं ताकि कोई फॉलो-अप न छूटे।', visual: '3-stage CRM pipeline infographic', cameraMotion: 'slow_zoom_out', transition: 'smoothleft', durationSec: 5.2 },
        { sceneType: 'cta_ending', onScreenText: `अभी DM ${goalObj.keyword} करें`, voiceover: `अपने बिजनेस के लिए प्रैक्टिकल ऑडिट प्लान पाने के लिए अभी ${goalObj.keyword} लिखकर DM करें।`, visual: `CTA card with ${goalObj.cta}`, cameraMotion: 'slow_zoom_in', transition: 'fade', durationSec: 4.4 }
      ],
      caption: `${shortInd} में सबसे बड़ी समस्या लीड्स की कमी नहीं, बल्कि समय पर सही जवाब और फॉलो-अप की कमी होती है।\n\nShrikantAI Innovations Pune के ${service} के साथ हर कॉल और व्हाट्सएप मैसेज को एक व्यवस्थित ग्राहक यात्रा में बदलें।\n\nआपकी टीम को सबसे ज्यादा समय किस काम में लगता है? अपना उद्योग और समस्या DM में लिखें।`,
      pinnedComment: `अपने बिजनेस का कस्टम वर्कफ़्लो मैप देखने के लिए "${goalObj.keyword}" लिखकर DM करें।`,
      firstDmReply: `नमस्ते! ShrikantAI Innovations Pune से जुड़ने के लिए धन्यवाद। आपका बिजनेस किस शहर में है और अभी सबसे बड़ा enquiry चैलेंज क्या है?`,
      followupDm: `नमस्ते, आपके ${shortInd} के लिए ${service} का एक छोटा डेमो स्लॉट उपलब्ध है। क्या कल २० मिनट की कॉल रखें?`,
      qualifyingQuestions: [
        'आपका व्यवसाय किस शहर और श्रेणी में है?',
        'रोज़ाना लगभग कितनी enquiries आती हैं?',
        'क्या आप अभी कोई CRM या ऑटोमेशन उपयोग करते हैं?'
      ]
    };
  }

  // English (en-IN)
  const enHooks = {
    pas: `${shortInd}: How many enquiries slip past before 9 AM?`,
    curiosity_hook: `Why great ${shortInd} still lose warm buyers silently`,
    owner_mistakes: `The costly speed-to-lead gap in ${shortInd}`,
    before_after: `Manual follow-ups vs. 5-second AI reception`,
    product_demo: `Inside an automated enquiry-to-booking workflow`,
    objection_handling: `Does AI automation replace your team's human warmth?`
  };
  const hook = enHooks[framework] || enHooks.pas;
  return {
    hook,
    hookReason: 'Pinpoints speed-to-lead friction specific to the buyer instead of vague AI promises.',
    pain: `${audience} lose high-intent prospects when calls go missed or Instagram/WhatsApp replies wait until staff is free.`,
    offer: service,
    scenes: [
      { sceneType: 'cinematic_opening', onScreenText: hook, voiceover: `Notice what happens when a high-intent prospect messages your ${shortInd.toLowerCase()} at 8 PM and hears nothing back.`, visual: `${shortInd} reception scene transitioning to evening enquiry alerts`, cameraMotion: 'slow_zoom_in', transition: 'fade', durationSec: 4.2 },
      { sceneType: 'problem_demo', onScreenText: 'Silence cools down buying intent', voiceover: 'By morning, that buyer has usually contacted two other providers in Pune who replied first.', visual: 'Smartphone missed call & unread WhatsApp message log', cameraMotion: 'pan_up', transition: 'smoothleft', durationSec: 5.5 },
      { sceneType: 'split_comparison', onScreenText: 'Scattered notes vs. guided intake', voiceover: 'Instead of chasing spreadsheets and screenshots, route every call and message into one live system.', visual: 'Side-by-side manual process vs. ShrikantAI automated funnel', cameraMotion: 'slow_zoom_in', transition: 'slideleft', durationSec: 5.5 },
      { sceneType: 'product_ui_demo', onScreenText: `${service} in action`, voiceover: 'Our WhatsApp and voice workflow answers common questions, qualifies the need, and books a slot directly.', visual: 'Realistic WhatsApp & booking confirmation mockup with sample data', cameraMotion: 'static_focus', transition: 'dissolve', durationSec: 6.0 },
      { sceneType: 'infographic_workflow', onScreenText: 'Clean CRM handoff for your team', voiceover: 'Your staff starts every morning with qualified leads, clear notes, and scheduled follow-ups ready to close.', visual: '3-stage workflow card: Capture -> Qualify -> Book Demo', cameraMotion: 'slow_zoom_out', transition: 'smoothleft', durationSec: 5.2 },
      { sceneType: 'cta_ending', onScreenText: `DM ${goalObj.keyword} for your audit`, voiceover: `Send a direct message with ${goalObj.keyword} and we will map this workflow around your business.`, visual: `Editorial CTA card featuring ${goalObj.cta}`, cameraMotion: 'slow_zoom_in', transition: 'fade', durationSec: 4.4 }
    ],
    caption: `Most ${shortInd.toLowerCase()} do not have a lead shortage—they have a response-time and follow-up gap.\n\nAt ShrikantAI Innovations Pune, we implement ${service} tailored to your actual enquiry flow so prospects get instant answers and your team steps in for the right conversations.\n\nReply with your industry and biggest enquiry bottleneck if you want a tailored breakdown.`,
    pinnedComment: `Want to see how this fits your ${shortInd.toLowerCase()}? DM "${goalObj.keyword}" with your city.`,
    firstDmReply: `Hi! Thanks for messaging ShrikantAI Innovations Pune. Which industry are you in, and where do most of your customer enquiries come from right now?`,
    followupDm: `Hi — sharing a quick follow-up. Would a 20-minute enquiry workflow audit this week help map out ${service} for your team?`,
    qualifyingQuestions: [
      'What type of business do you run and in which city?',
      'Do most enquiries arrive via phone calls, WhatsApp, or Instagram?',
      'What is the main bottleneck—missed calls, slow replies, or follow-ups?'
    ]
  };
}

export async function generateStrategyReel(input = {}, posts = [], events = []) {
  const industry = trim(input.industry, 100) || 'Dental Clinics';
  const audience = trim(input.audience, 140) || `${industry} owners and decision-makers`;
  const service = SERVICES.includes(input.service) ? input.service : 'WhatsApp AI Automation';
  const language = ['auto', 'mr-IN', 'hi-IN', 'en-IN'].includes(input.language) ? input.language : 'auto';
  const style = ['energetic', 'professional', 'storytelling', 'cinematic'].includes(input.style) ? input.style : 'professional';
  const frameworkObj = CREATIVE_FRAMEWORKS.find(f => f.id === input.framework) || CREATIVE_FRAMEWORKS[0];
  const goalObj = CONVERSION_GOALS.find(g => g.id === input.conversionGoal) || CONVERSION_GOALS[0];
  const profile = profileFor(industry);
  const creativeStyle = STYLE_IDS.includes(input.creativeStyle) ? input.creativeStyle : profile.recommendedStyle;
  const voiceGender = ['male', 'female'].includes(input.voiceGender) ? input.voiceGender : 'male';
  const location = trim(input.location, 100) || 'Pune, Maharashtra, India';

  const opt = buildOptimizationContext(posts, events);
  const resolvedLang = language === 'auto'
    ? (/(dental|clinic|pune|local|laundry|salon)/i.test(`${industry} ${location}`) ? 'mr-IN' : 'en-IN')
    : language;

  const ai = await askJson(
    `You are a world-class direct-response creative director and conversion strategist for ShrikantAI Innovations Pune.
Company services: AI Business Automation, WhatsApp AI Automation, AI Voice Agents, CRM & Lead Management, AI Marketing Automation, Clinic Growth Solutions, Business Process Automation, AI Visibility & Digital Growth.
Objective: Generate ONE high-conversion Instagram Reel using the "${frameworkObj.name}" framework (${frameworkObj.goal}) targeting "${goalObj.label}".
CRITICAL RULES:
- Never invent customer names, testimonials, case study metrics, revenue guarantees, or fake urgency.
- Avoid repeating these recently used hooks: ${JSON.stringify(opt.recentHooks.slice(-8))}
- This Reel must feel like REAL HUMAN BEHAVIOUR filmed on a phone, NOT software UI, NOT dashboards, NOT mockups, NOT AI-looking graphics.
- Tell a small relatable human story: a real person (shop owner, receptionist, patient, customer) in a specific everyday moment, with a natural emotion (worry, impatience, relief, pride). Vary the story, setting and hook every time; never reuse a generic template.
- Structure 6 scenes totaling 22–34 seconds, one human moment per scene:
  Scene 1 (0-3s): Pattern-interrupt moment that stops the scroll (\"cinematic_opening\")
  Scene 2 (3-8s): The person feeling the pain (\"problem_demo\")
  Scene 3 (8-15s): The consequence in human terms, e.g. customer walks away or owner stays late (\"split_comparison\")
  Scene 4 (15-24s): The relief moment once replies/bookings happen automatically (\"product_ui_demo\")
  Scene 5 (24-29s): The calmer, in-control owner or team (\"infographic_workflow\")
  Scene 6 (29-34s): Single clear CTA (\"cta_ending\") asking to DM \"${goalObj.keyword}\"
- Every scene needs \"footageQuery\": 2-5 plain English words to search real stock video of people (e.g. \"shop owner worried phone\", \"receptionist busy phone\", \"customer waiting impatient\", \"smiling woman reading phone\"). Real people, real settings, no screens or graphics. Each scene's footageQuery must differ.
- "visual" must describe ONLY what a camera can film with real people: faces, hands, phones held in hand, desks, shops, clinics, customers. NEVER animated lines, graphics, UI, screens with apps, overlays, infographics or watercolor effects. Never mention AI, software or dashboards in "visual".
- footageQuery: describe the person + emotion + place in 3-5 plain English words, no abstract words (no "AI", "automation", "workflow", "CRM").
- Language quality: write like a native speaker talks to a friend. For Marathi use natural spoken Marathi (e.g. "रात्री १० वाजता पण फोन वाजतोय", "पेशंट दुसऱ्या क्लिनिकला गेला"); never word-by-word translation, never invented phrases, correct grammar. onScreenText must be a short complete natural phrase that a Marathi speaker would actually say. If unsure of a word, use a simple common one or the English word.
- Always fill qualifyingQuestions with 2-3 non-empty questions, and pinnedComment, firstDmReply and followupDm with non-empty text.
- Spoken lines sound like a real person talking, conversational, no marketing jargon, no buzzword lists.
- For Marathi (mr-IN) or Hindi (hi-IN), write natural everyday Devanagari spoken lines (English tech terms like WhatsApp/AI/CRM allowed) and concise punchy onScreenText (max 7 words).
Return ONLY valid JSON:
{
  "languageCode": "mr-IN|hi-IN|en-IN",
  "hook": "...",
  "hookReason": "...",
  "creativeScore": 84,
  "audience": "...",
  "pain": "...",
  "offer": "...",
  "scenes": [
    {
      "sceneType": "cinematic_opening|problem_demo|product_ui_demo|split_comparison|infographic_workflow|social_proof|cta_ending",
      "onScreenText": "...",
      "voiceover": "...",
      "visual": "...",
      "footageQuery": "...",
      "cameraMotion": "slow_zoom_in|pan_up|static_focus|slow_zoom_out",
      "transition": "fade|smoothleft|slideleft|dissolve",
      "durationSec": 4.5
    }
  ],
  "caption": "...",
  "hashtags": ["6 to 8 relevant tags without #"],
  "pinnedComment": "...",
  "firstDmReply": "...",
  "followupDm": "...",
  "qualifyingQuestions": ["...", "..."]
}`,
    JSON.stringify({
      industry, audience, service, location,
      language: resolvedLang,
      tone: style,
      creativeStyle,
      framework: frameworkObj.id,
      conversionGoal: goalObj.id,
      dmKeyword: goalObj.keyword,
      optimizationMemory: { bestFramework: opt.bestFramework, bestCta: opt.bestCta }
    })
  );

  const fallback = buildFallbackScenes({
    industry, audience, service, languageCode: resolvedLang, framework: frameworkObj.id, creativeStyle, goalObj, usedHooks: opt.recentHooks
  });

  const aiData = ai?.data;
  const aiScenes = Array.isArray(aiData?.scenes) ? aiData.scenes.slice(0, 7) : [];
  const validAi = aiData && aiScenes.length >= 5 && !aiScenes.some(s => !trim(s?.onScreenText, 120) || !trim(s?.voiceover, 400));

  const languageCode = validAi && ['mr-IN', 'hi-IN', 'en-IN'].includes(aiData.languageCode) ? aiData.languageCode : resolvedLang;
  // Native-speaker polish for Marathi/Hindi: the first model drafts the idea, a second pass fixes unnatural wording.
  if (validAi && ['mr-IN', 'hi-IN'].includes(languageCode)) {
    const langName = languageCode === 'mr-IN' ? 'Marathi' : 'Hindi';
    const polished = await askJson(
      `You are a native ${langName} copy editor for Instagram Reels spoken in Maharashtra/India. Rewrite each line so it sounds like a real person speaking naturally to a friend: simple everyday words, correct grammar and gender, no literal word-by-word translation, no invented or odd phrases, no formal/bookish words. Keep the meaning, keep the same number of scenes, keep onScreenText under 7 words as a complete natural phrase, keep English tech words (WhatsApp, AI, DM, CRM, booking, appointment) as people actually say them. Keep any DM keyword exactly as given. Return ONLY JSON: {"hook":"...","scenes":[{"onScreenText":"...","voiceover":"..."}]}`,
      JSON.stringify({ hook: aiData.hook, scenes: aiScenes.map(s => ({ onScreenText: s.onScreenText, voiceover: s.voiceover })) }),
      { prefer: 'gemini' }
    );
    const ps = polished?.data?.scenes;
    if (Array.isArray(ps) && ps.length === aiScenes.length && ps.every(x => trim(x?.onScreenText, 120) && trim(x?.voiceover, 400))) {
      ps.forEach((x, i) => { aiScenes[i].onScreenText = x.onScreenText; aiScenes[i].voiceover = x.voiceover; });
      if (trim(polished.data.hook, 160)) aiData.hook = polished.data.hook;
      console.log(`Marathi/Hindi polish applied via ${polished.provider}/${polished.model}`);
    }
  }
  const rawScenes = validAi ? aiScenes : fallback.scenes;
  const scenes = rawScenes.map((s, idx) => ({
    sceneType: trim(s.sceneType, 40) || fallback.scenes[idx]?.sceneType || 'product_ui_demo',
    onScreenText: trim(s.onScreenText, 110),
    voiceover: trim(s.voiceover, 320),
    visual: trim(s.visual, 240) || 'Realistic domain workflow scene',
    footageQuery: trim(s.footageQuery, 80).replace(/[^\p{L}\p{N} ]/gu, '').trim(),
    cameraMotion: trim(s.cameraMotion, 30) || 'slow_zoom_in',
    transition: trim(s.transition, 30) || (idx % 2 ? 'smoothleft' : 'fade'),
    durationSec: Math.min(8, Math.max(2.8, Number(s.durationSec) || 4.8))
  }));

  const rawHashtags = validAi && Array.isArray(aiData.hashtags)
    ? aiData.hashtags.map(h => String(h).replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 8)
    : [];
  const defaultTags = [
    location.split(',')[0].replace(/[^A-Za-z0-9]/g, '') || 'Pune',
    'PuneBusiness',
    industry.split(/[\s,]+/)[0]?.replace(/[^A-Za-z0-9]/g, '') || 'SmallBusinessIndia',
    'AIAutomation',
    'WhatsAppAutomation',
    'ShrikantAI'
  ].filter(Boolean);
  const hashtags = (rawHashtags.length >= 4 ? rawHashtags : defaultTags).slice(0, 8);

  return {
    provider: validAi ? ai.provider : 'strategy_engine',
    languageCode,
    framework: frameworkObj.id,
    frameworkName: frameworkObj.name,
    creativeStyle,
    conversionGoal: goalObj.id,
    conversionGoalLabel: goalObj.label,
    dmKeyword: goalObj.keyword,
    cta: goalObj.cta,
    voiceGender,
    audience: validAi ? (trim(aiData.audience, 160) || audience) : audience,
    hook: validAi ? (trim(aiData.hook, 180) || scenes[0].onScreenText) : fallback.hook,
    hookReason: validAi ? (trim(aiData.hookReason, 300) || fallback.hookReason) : fallback.hookReason,
    pain: validAi ? (trim(aiData.pain, 300) || fallback.pain) : fallback.pain,
    offer: validAi ? (trim(aiData.offer, 180) || service) : service,
    creativeScore: validAi ? Math.max(1, Math.min(100, Number(aiData.creativeScore) || 82)) : 80,
    scenes,
    captionBody: validAi ? (trim(aiData.caption, 1200) || fallback.caption) : fallback.caption,
    hashtags,
    pinnedComment: validAi ? (trim(aiData.pinnedComment, 280) || fallback.pinnedComment) : fallback.pinnedComment,
    firstDmReply: validAi ? (trim(aiData.firstDmReply, 400) || fallback.firstDmReply) : fallback.firstDmReply,
    followupDm: validAi ? (trim(aiData.followupDm, 400) || fallback.followupDm) : fallback.followupDm,
    qualifyingQuestions: (validAi && Array.isArray(aiData.qualifyingQuestions)
      ? aiData.qualifyingQuestions.map(q => trim(q, 180)).filter(Boolean).slice(0, 3)
      : []).length
      ? aiData.qualifyingQuestions.map(q => trim(q, 180)).filter(Boolean).slice(0, 3)
      : fallback.qualifyingQuestions
  };
}

export function analyzePerformance(posts = [], events = [], igConnected = false) {
  const reelPosts = posts.filter(p => p.format === 'reel' || p.generationType === 'revenue_first');
  let viewsSum = 0, viewsKnown = 0;
  let reachSum = 0, reachKnown = 0;
  let watchTimeSum = 0, watchKnown = 0;
  let retentionSum = 0, retentionKnown = 0;
  let sharesSum = 0, savesSum = 0;

  const hookCounts = new Map();
  const topicCounts = new Map();
  const frameworkStats = new Map();
  const ctaStats = new Map();
  const slotStats = new Map();

  const perPost = reelPosts.map(p => {
    const m = p.insights || p.metrics || {};
    const views = Number.isFinite(Number(m.views)) ? Number(m.views) : null;
    const reach = Number.isFinite(Number(m.reach)) ? Number(m.reach) : null;
    const watchTimeSec = Number.isFinite(Number(m.watchTimeSec)) ? Number(m.watchTimeSec) : null;
    const avgViewDurationSec = Number.isFinite(Number(m.avgViewDurationSec)) ? Number(m.avgViewDurationSec) : null;
    const retentionPct = Number.isFinite(Number(m.retentionPct)) ? Number(m.retentionPct) : null;
    const shares = Number.isFinite(Number(m.shares)) ? Number(m.shares) : null;
    const saves = Number.isFinite(Number(m.saves)) ? Number(m.saves) : null;

    if (views !== null) { viewsSum += views; viewsKnown++; }
    if (reach !== null) { reachSum += reach; reachKnown++; }
    if (watchTimeSec !== null) { watchTimeSum += watchTimeSec; watchKnown++; }
    if (retentionPct !== null) { retentionSum += retentionPct; retentionKnown++; }
    if (shares !== null) sharesSum += shares;
    if (saves !== null) savesSum += saves;

    const pEvents = events.filter(e => e.postId === p.id);
    const profileVisits = pEvents.filter(e => e.type === 'profile_visit').length;
    const dmEnquiries = pEvents.filter(e => e.type === 'dm_received').length;
    const whatsappLeads = pEvents.filter(e => e.type === 'whatsapp_lead' || e.type === 'qualified_enquiry').length;
    const demoBookings = pEvents.filter(e => e.type === 'demo_booked').length;
    const payingCustomers = pEvents.filter(e => e.type === 'client_won').length;
    const revenue = pEvents.filter(e => e.type === 'client_won').reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const conversionWeight = dmEnquiries * 2 + whatsappLeads * 3 + demoBookings * 5 + payingCustomers * 10;

    const hKey = String(p.hook || '').trim().toLowerCase().slice(0, 48);
    if (hKey) hookCounts.set(hKey, (hookCounts.get(hKey) || 0) + 1);
    const tKey = `${p.audience || 'general'}::${p.offer || 'ai'}`.toLowerCase();
    topicCounts.set(tKey, (topicCounts.get(tKey) || 0) + 1);

    const fw = p.framework || 'pas';
    const fwAcc = frameworkStats.get(fw) || { framework: fw, reels: 0, leads: 0, demos: 0, customers: 0, revenue: 0 };
    fwAcc.reels += 1; fwAcc.leads += dmEnquiries + whatsappLeads; fwAcc.demos += demoBookings; fwAcc.customers += payingCustomers; fwAcc.revenue += revenue;
    frameworkStats.set(fw, fwAcc);

    const ctaKey = p.dmKeyword || 'GROWTH';
    const ctaAcc = ctaStats.get(ctaKey) || { cta: ctaKey, reels: 0, enquiries: 0, customers: 0, revenue: 0 };
    ctaAcc.reels += 1; ctaAcc.enquiries += dmEnquiries + whatsappLeads; ctaAcc.customers += payingCustomers; ctaAcc.revenue += revenue;
    ctaStats.set(ctaKey, ctaAcc);

    if (p.scheduledAt) {
      const hr = new Date(p.scheduledAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: true });
      const slotAcc = slotStats.get(hr) || { slot: `${hr} IST`, reels: 0, score: 0 };
      slotAcc.reels += 1; slotAcc.score += conversionWeight + (views || 0) / 500;
      slotStats.set(hr, slotAcc);
    }

    return {
      id: p.id,
      hook: p.hook,
      audience: p.audience,
      offer: p.offer,
      framework: fw,
      creativeStyle: p.creativeStyle || 'executive_kinetic',
      dmKeyword: ctaKey,
      status: p.status,
      scheduledAt: p.scheduledAt,
      insights: {
        views, reach, watchTimeSec, avgViewDurationSec, retentionPct, shares, saves,
        source: m.source || (views !== null ? 'recorded' : 'unavailable')
      },
      conversions: { profileVisits, dmEnquiries, whatsappLeads, demoBookings, payingCustomers, revenue },
      conversionWeight
    };
  });

  const sortedByPerf = [...perPost].sort((a, b) => (b.conversions.revenue - a.conversions.revenue) || (b.conversionWeight - a.conversionWeight) || ((b.insights.views || 0) - (a.insights.views || 0)));
  const topHooks = sortedByPerf.filter(p => p.conversionWeight > 0 || (p.insights.views || 0) > 0).slice(0, 4);
  const weakHooks = [...perPost].filter(p => p.status === 'published' && p.conversionWeight === 0 && (p.insights.views || 0) === 0).slice(0, 4);
  const repetitiveTopics = [...topicCounts.entries()].filter(([, count]) => count > 2).map(([topic, count]) => ({ topic: topic.replace('::', ' · '), count }));

  return {
    generatedAt: new Date().toISOString(),
    metaInsightsAvailable: igConnected && viewsKnown > 0,
    metaStatusMessage: igConnected
      ? (viewsKnown > 0 ? 'Partial or recorded Meta Insights present.' : 'Instagram connected; Meta video retention/views require per-post Insights sync or manual entry.')
      : 'Meta Insights API unavailable until IG_USER_ID and IG_ACCESS_TOKEN are configured. Missing reach/retention fields are shown as Unavailable.',
    summary: {
      totalReels: reelPosts.length,
      publishedReels: reelPosts.filter(p => p.status === 'published').length,
      views: viewsKnown ? viewsSum : null,
      reach: reachKnown ? reachSum : null,
      avgWatchTimeSec: watchKnown ? Number((watchTimeSum / watchKnown).toFixed(1)) : null,
      avgRetentionPct: retentionKnown ? Number((retentionSum / retentionKnown).toFixed(1)) : null,
      shares: viewsKnown || sharesSum > 0 ? sharesSum : null,
      saves: viewsKnown || savesSum > 0 ? savesSum : null,
      profileVisits: events.filter(e => e.type === 'profile_visit').length,
      dmEnquiries: events.filter(e => e.type === 'dm_received').length,
      whatsappLeads: events.filter(e => e.type === 'whatsapp_lead' || e.type === 'qualified_enquiry').length,
      demoBookings: events.filter(e => e.type === 'demo_booked').length,
      payingCustomers: events.filter(e => e.type === 'client_won').length,
      revenue: events.filter(e => e.type === 'client_won').reduce((s, e) => s + (Number(e.amount) || 0), 0)
    },
    topHooks,
    weakHooks,
    repetitiveTopics,
    bestFrameworks: [...frameworkStats.values()].sort((a, b) => (b.revenue - a.revenue) || (b.leads - a.leads)),
    bestCtas: [...ctaStats.values()].sort((a, b) => (b.revenue - a.revenue) || (b.enquiries - a.enquiries)),
    optimalSchedule: [...slotStats.values()].sort((a, b) => b.score - a.score).slice(0, 4),
    optimizationRecommendations: buildOptimizationAdvice(perPost, repetitiveTopics, frameworkStats, ctaStats),
    posts: perPost
  };
}

function buildOptimizationAdvice(perPost, repetitiveTopics, frameworkStats, ctaStats) {
  const tips = [];
  if (!perPost.length) {
    return ['Generate your first 3 Reels across distinct industries and frameworks (e.g., Clinic Authority, WhatsApp Live Flow, Missed-Call Rescue) to start collecting real conversion data.'];
  }
  if (repetitiveTopics.length) {
    tips.push(`Topic fatigue risk: "${repetitiveTopics[0].topic}" appeared ${repetitiveTopics[0].count} times. Rotate to another industry or objection-handling angle next.`);
  }
  const topFw = [...frameworkStats.values()].sort((a, b) => (b.revenue - a.revenue) || (b.leads - a.leads))[0];
  if (topFw && (topFw.leads > 0 || topFw.revenue > 0)) {
    tips.push(`Highest conversion framework so far: "${topFw.framework}" (${topFw.leads} enquiries, ₹${topFw.revenue.toLocaleString('en-IN')} revenue). Use it on your next priority service.`);
  }
  const topCta = [...ctaStats.values()].sort((a, b) => b.enquiries - a.enquiries)[0];
  if (topCta && topCta.enquiries > 0) {
    tips.push(`Best-performing DM keyword: "${topCta.cta}" generated ${topCta.enquiries} enquiry events.`);
  }
  const withViewsNoDm = perPost.filter(p => (p.insights.views || 0) >= 200 && p.conversions.dmEnquiries === 0 && p.conversions.whatsappLeads === 0);
  if (withViewsNoDm.length) {
    tips.push(`${withViewsNoDm.length} Reel(s) received views without DMs. Tighten the final 4-second CTA screen and pin a qualifying comment question.`);
  }
  if (!tips.length) {
    tips.push('Record real DMs, WhatsApp replies, demos, and closed deals per Reel so the Strategy Engine can prioritize winning hooks and CTAs.');
  }
  return tips;
}

export function buildAttributionDashboard(db) {
  const posts = db.social || [];
  const events = db.socialEvents || [];
  const leads = db.leads || [];
  const payments = db.revenuePayments || [];

  const reelRows = posts.filter(p => p.format === 'reel' || p.generationType === 'revenue_first').map(p => {
    const pEvents = events.filter(e => e.postId === p.id);
    const linkedLeads = leads.filter(l => l.reelId === p.id || l.sourcePostId === p.id);
    const eventRev = pEvents.filter(e => e.type === 'client_won').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const paidLedgerRev = payments.filter(pay => pay.status === 'paid' && (pay.reelId === p.id || linkedLeads.some(l => l.id === pay.leadId))).reduce((s, pay) => s + (Number(pay.amount) || 0), 0);
    const pipelineVal = linkedLeads.filter(l => !['won', 'lost'].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0);

    return {
      reelId: p.id,
      campaignId: p.campaignId || p.framework || 'organic',
      hook: p.hook,
      audience: p.audience,
      offer: p.offer || 'AI Automation',
      cta: p.dmKeyword || 'GROWTH',
      status: p.status,
      dms: pEvents.filter(e => e.type === 'dm_received').length,
      qualifiedLeads: Math.max(linkedLeads.length, pEvents.filter(e => e.type === 'qualified_enquiry' || e.type === 'whatsapp_lead').length),
      demosBooked: pEvents.filter(e => e.type === 'demo_booked').length,
      clientsWon: pEvents.filter(e => e.type === 'client_won').length,
      pipelineValue: pipelineVal,
      collectedRevenue: Math.max(eventRev, paidLedgerRev)
    };
  });

  const attributedLeads = leads.filter(l => l.reelId || l.sourcePostId || l.leadSource === 'instagram_reel' || l.leadSource === 'whatsapp_reel');

  return {
    summary: {
      totalReels: reelRows.length,
      totalDms: reelRows.reduce((s, r) => s + r.dms, 0),
      totalLeads: Math.max(attributedLeads.length, reelRows.reduce((s, r) => s + r.qualifiedLeads, 0)),
      totalDemos: reelRows.reduce((s, r) => s + r.demosBooked, 0),
      totalWon: reelRows.reduce((s, r) => s + r.clientsWon, 0),
      pipelineValue: reelRows.reduce((s, r) => s + r.pipelineValue, 0),
      collectedRevenue: reelRows.reduce((s, r) => s + r.collectedRevenue, 0)
    },
    reels: reelRows,
    attributedLeads: attributedLeads.map(l => ({
      id: l.id,
      name: l.name,
      industry: l.industry,
      location: l.location,
      phone: l.phone,
      reelId: l.reelId || l.sourcePostId || '',
      campaignId: l.campaignId || '',
      ctaUsed: l.ctaUsed || '',
      leadSource: l.leadSource || 'instagram_reel',
      status: l.status,
      estimatedValue: Number(l.estimatedValue) || 0,
      createdAt: l.createdAt
    }))
  };
}