import type { ForensicVerdict, Locale } from '@wasslcheck/core';

export interface UiStrings {
  brandName: string;
  brandSub: string;
  privacyBadge: string;
  tabInspector: string;
  tabBanking: string;
  tabLedger: string;
  tabGuide: string;
  heroTitle: string;
  heroDesc: string;
  dropTitle: string;
  dropSubtitle: string;
  dropButton: string;
  merchantBoxTitle: string;
  expectedRipLabel: string;
  expectedRipPlaceholder: string;
  expectedAmountLabel: string;
  expectedAmountPlaceholder: string;
  recordReplayLabel: string;
  ocrOptionalLabel: string;
  ocrPlaceholder: string;
  demoLabTitle: string;
  demoLabSubtitle: string;
  demoReplayBtn: string;
  trustScoreLabel: string;
  extractedTitle: string;
  findingsTitle: string;
  pdfXrayTitle: string;
  imageElaTitle: string;
  elaOverlayToggle: string;
  elaOpacityLabel: string;
  exportProfileBtn: string;
  exportJsonBtn: string;
  copySuccess: string;
  verdictLabels: Record<ForensicVerdict, string>;
  bankingTitle: string;
  bankingDesc: string;
  ccpInputLabel: string;
  ccpInputPlaceholder: string;
  feeInputLabel: string;
  feeTableTitle: string;
  ledgerTitle: string;
  ledgerDesc: string;
  ledgerEmpty: string;
  ledgerClearBtn: string;
  ledgerExportBtn: string;
  guideTitle: string;
  guideSubtitle: string;
  noFileYet: string;
  reanalyzeBtn: string;
}

export const UI_STRINGS: Record<Locale, UiStrings> = {
  ar: {
    brandName: 'وصل شيك — WasslCheck',
    brandSub: 'مختبر التحليل الجنائي المحلي لوصولات الدفع الجزائرية',
    privacyBadge: '100% محلي • لا يُرفع أي ملف للإنترنت',
    tabInspector: 'الفاحص الجنائي',
    tabBanking: 'حاسبة CCP / RIP والعمولات',
    tabLedger: 'سجل منع التكرار',
    tabGuide: 'كيف يعمل وإضافة المتصفح',
    heroTitle: 'اكشف تزوير وصولات بريدي موب وSATIM في ثانية واحدة',
    heroDesc:
      'محرك مفتوح المصدر يفحص البنية الداخلية لملفات PDF، مفاتيح RIP/CCP الرياضية، عمولات بريد الجزائر، الخريطة الحرارية لبكسلات لقطات الشاشة (ELA)، وإعادة استخدام نفس الوصل — بالكامل داخل متصفحك.',
    dropTitle: 'اسحب وصل الدفع هنا (PDF / PNG / JPG) أو اضغط Ctrl+V للصق لقطة شاشة',
    dropSubtitle: 'يُعالَج الملف داخل ذاكرة جهازك فقط ولا يغادر متصفحك أبداً',
    dropButton: 'اختيار ملف وصل',
    merchantBoxTitle: 'مطابقة بيانات التاجر (اختياري — يُحفظ محلياً)',
    expectedRipLabel: 'رقم RIP أو CCP الخاص بك (المستلم)',
    expectedRipPlaceholder: 'مثال: 00799999000000020091 أو 200',
    expectedAmountLabel: 'المبلغ المتوقع للطلبية (دج)',
    expectedAmountPlaceholder: 'مثال: 15000',
    recordReplayLabel: 'تسجيل بصمة الوصل المشفّرة في سجل منع التكرار تلقائياً',
    ocrOptionalLabel: 'نص إضافي / OCR (اختياري عند فحص لقطات الشاشة)',
    ocrPlaceholder: 'يمكنك لصق النص المستخرج من لقطة الشاشة هنا لفحص الـ RIP والعمولة أيضاً...',
    demoLabTitle: 'مختبر التجربة الفورية (وصولات اختبار اصطناعية جاهزة)',
    demoLabSubtitle: 'اضغط على أي نموذج لمشاهدة كيف يصطاد المحرّك التزوير الحقيقي في PDF ولقطات الشاشة:',
    demoReplayBtn: 'تجربة هجوم إعادة استخدام نفس الوصل (Replay Attack)',
    trustScoreLabel: 'درجة الثقة الجنائية',
    extractedTitle: 'البيانات المستخرجة من الوصل',
    findingsTitle: 'التقرير الجنائي التفصيلي',
    pdfXrayTitle: 'الأشعة السينية لبنية ملف PDF (X-Ray)',
    imageElaTitle: 'الفحص البصري والخريطة الحرارية للتلاعب (ELA Heatmap)',
    elaOverlayToggle: 'إظهار طبقة الخريطة الحرارية ELA',
    elaOpacityLabel: 'شفافية الطبقة',
    exportProfileBtn: 'تصدير بصمة مجهولة للـ GitHub (بدون بيانات شخصية)',
    exportJsonBtn: 'تحميل التقرير JSON',
    copySuccess: 'تم النسخ بنجاح!',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'متسق وسليم جنائياً',
      NEEDS_MANUAL_CHECK: 'يتطلب مراجعة يدوية',
      SUSPICIOUS: 'مشبوه — يُرجى الحذر الشديد',
      LIKELY_FORGED: 'خطر حرج — تزوير أو تكرار مرجّح جداً',
    },
    bankingTitle: 'حاسبة ومدقق CCP / RIP / RIB وعمولات BaridiMob',
    bankingDesc:
      'تحقق من صحة أي رقم RIP أو RIB جزائري (خوارزمية بنك الجزائر Modulo 97)، أو حوّل رقم CCP إلى RIP كامل مع حساب عمولة بريدي موب الرسمية.',
    ccpInputLabel: 'أدخل رقم CCP (حتى 10 أرقام) أو رقم RIP/RIB كامل (20 رقماً)',
    ccpInputPlaceholder: 'مثال: 200 أو 00799999000000020091',
    feeInputLabel: 'المبلغ المحوّل عبر BaridiMob (دج)',
    feeTableTitle: 'جدول عمولات تحويلات BaridiMob الرسمية (بريد الجزائر)',
    ledgerTitle: 'سجل منع التكرار المحلي (Privacy-Preserving Replay Ledger)',
    ledgerDesc:
      'يُخزّن هذا السجل بصمات SHA-256 مشفّرة وبصمات dHash بصرية فقط داخل متصفحك (بدون أي اسم أو رقم RIP أو مبلغ) لاكتشاف المحتالين الذين يرسلون نفس الوصل الحقيقي أكثر من مرة.',
    ledgerEmpty: 'السجل فارغ حالياً. فعّل خيار التسجيل التلقائي عند فحص أول وصل.',
    ledgerClearBtn: 'مسح السجل المحلي',
    ledgerExportBtn: 'تصدير السجل JSON',
    guideTitle: 'البنية الهندسية ذات الطبقات الأربع + إضافة المتصفح',
    guideSubtitle: 'كيف تحمي متجرك الإلكتروني أو عملك الحر في الجزائر باستخدام WasslCheck',
    noFileYet: 'اختر وصلاً من جهازك أو جرّب أحد النماذج الجاهزة أعلاه لبدء الفحص الجنائي.',
    reanalyzeBtn: 'إعادة الفحص بهذه الإعدادات',
  },
  fr: {
    brandName: 'WasslCheck (وصل شيك)',
    brandSub: 'Laboratoire forensique local pour reçus de paiement algériens',
    privacyBadge: '100% Local • Zéro envoi serveur',
    tabInspector: 'Inspecteur Forensique',
    tabBanking: 'Calculateur CCP / RIP & Frais',
    tabLedger: 'Registre Anti-Rejeu',
    tabGuide: 'Architecture & Extension',
    heroTitle: 'Détectez les faux reçus BaridiMob & SATIM en une seconde',
    heroDesc:
      'Moteur open-source analysant la structure binaire PDF, les clés RIP/CCP Modulo 97, le barème des frais Algérie Poste, la carte thermique ELA des captures et la réutilisation de reçus — 100% dans votre navigateur.',
    dropTitle: 'Glissez un reçu (PDF / PNG / JPG) ou faites Ctrl+V pour coller une capture',
    dropSubtitle: 'Traitement strictement local en mémoire — vos fichiers ne quittent jamais votre appareil',
    dropButton: 'Choisir un fichier',
    merchantBoxTitle: 'Vérification marchand (optionnel — sauvegardé localement)',
    expectedRipLabel: 'Votre RIP ou CCP bénéficiaire',
    expectedRipPlaceholder: 'Ex : 00799999000000020091 ou 200',
    expectedAmountLabel: 'Montant attendu (DZD)',
    expectedAmountPlaceholder: 'Ex : 15000',
    recordReplayLabel: 'Enregistrer automatiquement l’empreinte salée dans le registre anti-rejeu',
    ocrOptionalLabel: 'Texte OCR optionnel (pour captures d’écran)',
    ocrPlaceholder: 'Collez ici le texte extrait de la capture pour vérifier RIP et frais...',
    demoLabTitle: 'Laboratoire de démo instantanée (spécimens synthétiques)',
    demoLabSubtitle: 'Cliquez sur un spécimen pour tester chaque couche de détection forensique :',
    demoReplayBtn: 'Simuler une attaque par rejeu (même reçu envoyé 2 fois)',
    trustScoreLabel: 'Score de confiance',
    extractedTitle: 'Champs algériens extraits',
    findingsTitle: 'Constats forensiques détaillés',
    pdfXrayTitle: 'Rayons X de la structure PDF',
    imageElaTitle: 'Analyse visuelle & Carte thermique ELA',
    elaOverlayToggle: 'Afficher la superposition thermique ELA',
    elaOpacityLabel: 'Opacité',
    exportProfileBtn: 'Exporter profil anonymisé GitHub (zéro PII)',
    exportJsonBtn: 'Télécharger rapport JSON',
    copySuccess: 'Copié !',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'Cohérent & intègre',
      NEEDS_MANUAL_CHECK: 'Vérification manuelle requise',
      SUSPICIOUS: 'Suspect — Prudence requise',
      LIKELY_FORGED: 'Risque critique — Falsification / Rejeu probable',
    },
    bankingTitle: 'Validateur CCP / RIP / RIB & Barème BaridiMob',
    bankingDesc:
      'Vérifiez la clé Modulo 97 (Banque d’Algérie) de tout RIB/RIP, convertissez un CCP en RIP 20 chiffres et vérifiez les frais officiels BaridiMob.',
    ccpInputLabel: 'Compte CCP (≤10 chiffres) ou RIP/RIB complet (20 chiffres)',
    ccpInputPlaceholder: 'Ex : 200 ou 00799999000000020091',
    feeInputLabel: 'Montant du virement BaridiMob (DZD)',
    feeTableTitle: 'Barème officiel des commissions BaridiMob (Algérie Poste)',
    ledgerTitle: 'Registre local anti-rejeu (sans données personnelles)',
    ledgerDesc:
      'Stocke uniquement des empreintes SHA-256 salées et des dHash visuels dans votre navigateur pour bloquer les reçus réutilisés.',
    ledgerEmpty: 'Le registre est vide. Activez l’enregistrement lors de votre première inspection.',
    ledgerClearBtn: 'Vider le registre',
    ledgerExportBtn: 'Exporter JSON',
    guideTitle: 'Architecture en 4 couches & Extension navigateur',
    guideSubtitle: 'Protégez votre boutique e-commerce ou activité freelance en Algérie avec WasslCheck',
    noFileYet: 'Importez un reçu ou sélectionnez un spécimen de démo ci-dessus.',
    reanalyzeBtn: 'Ré-analyser avec ces paramètres',
  },
  en: {
    brandName: 'WasslCheck (وصل شيك)',
    brandSub: '100% Local Forensic Studio for Algerian Payment Receipts',
    privacyBadge: '100% Local • Zero Cloud Upload',
    tabInspector: 'Forensic Inspector',
    tabBanking: 'CCP / RIP & Fee Lab',
    tabLedger: 'Replay Ledger',
    tabGuide: 'How It Works & Extension',
    heroTitle: 'Catch Forged BaridiMob & SATIM Receipts in Under a Second',
    heroDesc:
      'Open-source forensic engine inspecting raw PDF structure, Algerian Mod-97 RIP/CCP math, Algérie Poste fee schedules, screenshot ELA heatmaps, and receipt replays — 100% inside your browser.',
    dropTitle: 'Drop a payment receipt (PDF / PNG / JPG) or press Ctrl+V to paste a screenshot',
    dropSubtitle: 'Analyzed purely in browser memory — your financial files never leave your device',
    dropButton: 'Choose Receipt File',
    merchantBoxTitle: 'Merchant Cross-Check (optional — stored locally)',
    expectedRipLabel: 'Your Merchant RIP or CCP',
    expectedRipPlaceholder: 'e.g. 00799999000000020091 or 200',
    expectedAmountLabel: 'Expected Order Amount (DZD)',
    expectedAmountPlaceholder: 'e.g. 15000',
    recordReplayLabel: 'Auto-record salted fingerprint in local Replay Ledger',
    ocrOptionalLabel: 'Optional OCR text (for screenshot banking validation)',
    ocrPlaceholder: 'Paste OCR text extracted from a screenshot to also verify RIP & fee math...',
    demoLabTitle: 'Instant Forensic Demo Lab (Synthetic Test Specimens)',
    demoLabSubtitle: 'Click any synthetic specimen to see all forensic layers in action:',
    demoReplayBtn: 'Simulate Replay Attack (Submit Same Genuine Receipt Twice)',
    trustScoreLabel: 'Forensic Trust Score',
    extractedTitle: 'Extracted Algerian Payment Fields',
    findingsTitle: 'Explainable Forensic Findings',
    pdfXrayTitle: 'PDF Structural X-Ray',
    imageElaTitle: 'Visual Pixel Forensics & ELA Heatmap',
    elaOverlayToggle: 'Show ELA Tamper Heatmap Overlay',
    elaOpacityLabel: 'Overlay Opacity',
    exportProfileBtn: 'Export PII-Free GitHub Profile JSON',
    exportJsonBtn: 'Download JSON Report',
    copySuccess: 'Copied!',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'Likely Authentic',
      NEEDS_MANUAL_CHECK: 'Needs Manual Verification',
      SUSPICIOUS: 'Suspicious — High Caution',
      LIKELY_FORGED: 'Critical Risk — Likely Forged / Replayed',
    },
    bankingTitle: 'Algerian CCP / RIP / RIB Validator & BaridiMob Fee Calculator',
    bankingDesc:
      'Verify any 20-digit Algerian RIB/RIP using Bank of Algeria Mod-97 rules, convert classic CCP accounts to RIP, and inspect official BaridiMob transfer fees.',
    ccpInputLabel: 'Enter CCP Account (1–10 digits) or Full 20-Digit RIP/RIB',
    ccpInputPlaceholder: 'e.g. 200 or 00799999000000020091',
    feeInputLabel: 'BaridiMob Transfer Amount (DZD)',
    feeTableTitle: 'Official Algérie Poste BaridiMob P2P Commission Brackets',
    ledgerTitle: 'Privacy-Preserving Local Replay Ledger',
    ledgerDesc:
      'Stores strictly salted SHA-256 transaction hashes and 64-bit visual dHashes in localStorage — zero PII — to catch reused genuine receipts.',
    ledgerEmpty: 'Ledger is empty. Enable auto-record while inspecting a receipt.',
    ledgerClearBtn: 'Clear Local Ledger',
    ledgerExportBtn: 'Export JSON',
    guideTitle: '4-Layer Forensic Architecture & Browser Extension',
    guideSubtitle: 'Defend your Algerian e-commerce store or freelance business with zero cloud lock-in',
    noFileYet: 'Upload a receipt file or click any synthetic specimen above to start.',
    reanalyzeBtn: 'Re-Analyze With Current Settings',
  },
};
