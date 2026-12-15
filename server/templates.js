// AI-free reel planner: proven hook-first structure written by hand (no LLM, no API key, no quota).
// Structure: 1 hook -> 2 relatable moment -> 3 cost of ignoring -> 4 fix -> 5 outcome -> 6 CTA (DM AUDIT).
// Each scene is [on-screen text (max 7 words), spoken line (one short sentence)].
export const CTA = {
  mr: ['DM करा: AUDIT', 'फ्री एन्क्वायरी ऑडिटसाठी आत्ताच DM करा, AUDIT लिहा.'],
  hi: ['DM करें: AUDIT', 'फ्री एन्क्वायरी ऑडिट के लिए अभी DM करें, AUDIT लिखें।'],
  en: ['DM the word: AUDIT', 'For a free enquiry audit, DM us the word AUDIT today.']
};

const INDUSTRIES = {
  clinic: {
    match: /clinic|dental|dentist|doctor|hospital|patient|क्लिनिक|दवाखान|डॉक्टर|पेशंट/i,
    tags: ['ClinicMarketing', 'DentalClinic', 'PatientCare'],
    mr: [['रोज किती पेशंट कॉल मिस होतात?', 'तुमचे किती पेशंट कॉल रोज मिस होतात, कधी मोजलेत का?'],
      ['पेशंट खुर्चीत, फोन वाजतोय', 'उपचार सुरू असतात आणि तिकडे फोन वाजत राहतो.'],
      ['तो पेशंट दुसरीकडे जातो', 'फोन उचलला नाही, की तो पेशंट दुसऱ्या क्लिनिकमध्ये जातो.'],
      ['WhatsApp बॉट लगेच उत्तर देतो', 'बॉट लगेच उत्तर देतो आणि अपॉइंटमेंट बुक करतो.'],
      ['एकही enquiry वाया नाही', 'मग एकही enquiry वाया जात नाही, आणि तुम्ही कामावर लक्ष देता.']],
    hi: [['रोज़ कितने पेशेंट कॉल मिस होते हैं?', 'आपके कितने पेशेंट कॉल रोज़ मिस होते हैं, कभी गिना है?'],
      ['पेशेंट कुर्सी पर, फोन बज रहा', 'इलाज चल रहा होता है और फोन बजता रहता है।'],
      ['वो पेशेंट दूसरे क्लिनिक चला गया', 'फोन नहीं उठा, तो वो पेशेंट दूसरे क्लिनिक चला जाता है।'],
      ['WhatsApp बॉट तुरंत जवाब देता है', 'बॉट तुरंत जवाब देता है और अपॉइंटमेंट बुक करता है।'],
      ['एक भी enquiry बेकार नहीं', 'फिर एक भी enquiry बेकार नहीं जाती, और आप काम पर ध्यान देते हैं।']],
    en: [['How many patient calls do you miss daily?', 'How many patient calls do you miss every day? Ever counted?'],
      ['Patient in the chair, phone ringing', 'You are treating a patient while the phone keeps ringing.'],
      ['That patient goes to another clinic', 'If nobody picks up, that patient books somewhere else.'],
      ['A WhatsApp bot replies instantly', 'A bot replies instantly and books the appointment for you.'],
      ['Zero enquiries wasted', 'Now no enquiry is wasted, and you focus on your patients.']]
  },
  laundry: {
    match: /laundry|dry ?clean|कपडे|लॉन्ड्री|ड्राय/i,
    tags: ['LaundryBusiness', 'DryCleaning', 'SmallBusinessIndia'],
    mr: [['कपडे तयार आहेत का? दिवसात किती कॉल?', 'दिवसभरात किती जण विचारतात, माझे कपडे तयार आहेत का?'],
      ['काम थांबवून फोन उचलावा लागतो', 'प्रत्येक वेळी काम थांबवून फोन उचलावा लागतो.'],
      ['वेळ जातो, ग्राहक चिडतात', 'वेळ वाया जातो आणि वाट पाहून ग्राहक चिडतात.'],
      ['कपडे तयार होताच WhatsApp मेसेज', 'कपडे तयार झाले की ग्राहकाला आपोआप WhatsApp मेसेज जातो.'],
      ['फोन कमी, ग्राहक खुश', 'फोन कमी येतात आणि ग्राहक जास्त खुश राहतात.']],
    hi: [['कपड़े तैयार हैं? दिन में कितने कॉल?', 'दिन भर में कितने लोग पूछते हैं, मेरे कपड़े तैयार हैं क्या?'],
      ['काम रोककर फोन उठाना पड़ता है', 'हर बार काम रोककर फोन उठाना पड़ता है।'],
      ['वक़्त जाता है, ग्राहक चिढ़ते हैं', 'वक़्त बर्बाद होता है और इंतज़ार से ग्राहक चिढ़ जाते हैं।'],
      ['कपड़े तैयार होते ही WhatsApp मैसेज', 'कपड़े तैयार होते ही ग्राहक को अपने आप WhatsApp मैसेज जाता है।'],
      ['फोन कम, ग्राहक ख़ुश', 'फोन कम आते हैं और ग्राहक ज़्यादा ख़ुश रहते हैं।']],
    en: [['Are my clothes ready? How many calls a day?', 'How many times a day do customers ask, are my clothes ready?'],
      ['You stop work to answer every call', 'Every single time, you stop work just to pick up the phone.'],
      ['Time wasted, customers annoyed', 'Your time is wasted and waiting customers get annoyed.'],
      ['Clothes ready? WhatsApp sends itself', 'When clothes are ready, the customer gets a WhatsApp message automatically.'],
      ['Fewer calls, happier customers', 'You get fewer calls and your customers are happier.']]
  },
  ngo: {
    match: /ngo|donor|donation|charity|trust|एनजीओ|देणगी|संस्था/i,
    tags: ['NGOIndia', 'DonorEngagement', 'SocialImpact'],
    mr: [['डोनरला रिप्लाय द्यायला उशीर?', 'देणगीदाराला रिप्लाय द्यायला तुम्हाला किती दिवस लागतात?'],
      ['मेसेज येतात, उत्तर द्यायला वेळ नाही', 'मेसेज येत राहतात, पण टीमकडे उत्तर द्यायला वेळ नसतो.'],
      ['उशीर झाला की विश्वास कमी होतो', 'उशीर झाला की देणगीदाराचा विश्वास हळूहळू कमी होतो.'],
      ['WhatsApp वर आपोआप उत्तर आणि पावती', 'WhatsApp वर आपोआप उत्तर आणि माहिती मिळते.'],
      ['डोनर जोडलेले राहतात', 'देणगीदार जोडलेले राहतात आणि टीम खऱ्या कामावर लक्ष देते.']],
    hi: [['डोनर को रिप्लाई देने में देर?', 'डोनर को जवाब देने में आपको कितने दिन लगते हैं?'],
      ['मैसेज आते हैं, जवाब का वक़्त नहीं', 'मैसेज आते रहते हैं, पर टीम के पास जवाब का वक़्त नहीं होता।'],
      ['देर हुई तो भरोसा कम होता है', 'देर होने पर डोनर का भरोसा धीरे-धीरे कम हो जाता है।'],
      ['WhatsApp पर अपने आप जवाब', 'WhatsApp पर अपने आप जवाब और जानकारी मिल जाती है।'],
      ['डोनर जुड़े रहते हैं', 'डोनर जुड़े रहते हैं और टीम असली काम पर ध्यान देती है।']],
    en: [['Slow to reply to donors?', 'How many days does it take you to reply to a donor?'],
      ['Messages pile up, no time to answer', 'Messages keep coming but your team has no time to answer.'],
      ['Every delay costs you trust', 'Every delay slowly costs you the donor\'s trust.'],
      ['WhatsApp replies automatically', 'WhatsApp answers donors automatically with the right information.'],
      ['Donors stay connected', 'Donors stay connected and your team focuses on real work.']]
  },
  local: {
    match: /./,
    tags: ['SmallBusinessIndia', 'LocalBusiness', 'BusinessGrowth'],
    mr: [['तुमची enquiry कुठे हरवते माहितीये?', 'तुमची enquiry नक्की कुठे हरवते, हे तुम्हाला माहितीये का?'],
      ['कॉल, WhatsApp, Instagram सगळीकडे विखुरलेली', 'कॉल, WhatsApp आणि Instagram, सगळीकडे enquiry विखुरलेली असते.'],
      ['उत्तर उशिरा, ग्राहक दुसरीकडे', 'उत्तर उशिरा दिलं, की ग्राहक दुसरीकडे निघून जातो.'],
      ['सगळी enquiry एकाच ठिकाणी, लगेच उत्तर', 'सगळी enquiry एका जागी येते आणि लगेच उत्तर जातं.'],
      ['प्रत्येक enquiry ग्राहकात बदला', 'मग प्रत्येक enquiry खऱ्या ग्राहकात बदलण्याची संधी मिळते.']],
    hi: [['आपकी enquiry कहाँ खो जाती है?', 'आपकी enquiry आख़िर कहाँ खो जाती है, पता है?'],
      ['कॉल, WhatsApp, Instagram बिखरे हुए', 'कॉल, WhatsApp और Instagram, हर जगह enquiry बिखरी रहती है।'],
      ['देर से जवाब, ग्राहक दूसरी जगह', 'जवाब देर से दिया, तो ग्राहक दूसरी जगह चला जाता है।'],
      ['सब enquiry एक जगह, तुरंत जवाब', 'सारी enquiry एक जगह आती है और तुरंत जवाब जाता है।'],
      ['हर enquiry को ग्राहक बनाएं', 'फिर हर enquiry को असली ग्राहक बनाने का मौका मिलता है।']],
    en: [['Do you know where your enquiries get lost?', 'Do you know where your enquiries actually get lost?'],
      ['Calls, WhatsApp, Instagram: all scattered', 'Calls, WhatsApp and Instagram: enquiries are scattered everywhere.'],
      ['Reply late and the customer leaves', 'Reply late, and that customer walks to your competitor.'],
      ['One inbox, instant reply', 'Every enquiry lands in one place and gets an instant reply.'],
      ['Turn every enquiry into a customer', 'Now every enquiry gets a real chance to become a customer.']]
  }
};

const CAPTION = {
  mr: 'तुमच्या बिझनेसमध्ये रोज किती enquiry वाया जातात? कमेंटमध्ये सांगा आणि हा रील शेअर करा.',
  hi: 'आपके बिज़नेस में रोज़ कितनी enquiry बेकार जाती हैं? कमेंट में बताइए और ये रील शेयर करें।',
  en: 'How many enquiries does your business lose every day? Tell us in the comments and share this reel.'
};

export function planTemplate(idea, language) {
  const lang = ['mr', 'hi', 'en'].includes(language) ? language : 'mr';
  const key = Object.keys(INDUSTRIES).find(k => INDUSTRIES[k].match.test(idea)) || 'local';
  const ind = INDUSTRIES[key];
  const scenes = [...ind[lang], CTA[lang]].map(([screen, voice]) => ({ screen, voice }));
  return {
    scenes, caption: CAPTION[lang], hashtags: [...ind.tags, 'AIAutomation', 'WhatsAppAutomation', 'Pune'],
    trend: '', why: `Hook-first 6-scene structure (${key}): question hook, relatable pain, cost, fix, outcome, DM AUDIT call to action.`, language: lang
  };
}
