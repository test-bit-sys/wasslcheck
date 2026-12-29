import type { ForensicVerdict, Locale } from '@wasslcheck/core';

export interface UiStrings {
  brandAr: string;
  privacyBadge: string;
  tabInspector: string;
  tabBanking: string;
  tabLedger: string;
  tabGuide: string;
  entryTitle: string;
  entrySubtitle: string;
  dropTitle: string;
  dropSubtitle: string;
  dropButton: string;
  expectedRipLabel: string;
  expectedRipPlaceholder: string;
  expectedAmountLabel: string;
  expectedAmountPlaceholder: string;
  recordReplayLabel: string;
  ocrOptionalLabel: string;
  ocrPlaceholder: string;
  samplesHeading: string;
  sampleCleanBaridi: string;
  sampleCleanSatim: string;
  sampleForgedPdf: string;
  sampleSubtleEdit: string;
  sampleBadRip: string;
  sampleTamperedPng: string;
  sampleReplay: string;
  trust1: string;
  trust2: string;
  trust3: string;
  newScanBtn: string;
  exportJsonBtn: string;
  exportProfileBtn: string;
  reanalyzeBtn: string;
  findingsTitle: string;
  receiptSlipTitle: string;
  pdfXrayTitle: string;
  imageElaTitle: string;
  elaOverlayToggle: string;
  elaOpacityLabel: string;
  passLabel: string;
  copyBtn: string;
  copySuccess: string;
  verdictLabels: Record<ForensicVerdict, string>;
  bankingTitle: string;
  bankingSubtitle: string;
  ripCardTitle: string;
  ccpInputLabel: string;
  ccpInputPlaceholder: string;
  feeCardTitle: string;
  feeInputLabel: string;
  ledgerTitle: string;
  ledgerSubtitle: string;
  ledgerEmpty: string;
  ledgerClearBtn: string;
  ledgerExportBtn: string;
  guideTitle: string;
  guideSubtitle: string;
  merchantQuickTitle: string;
}

export const UI_STRINGS: Record<Locale, UiStrings> = {
  ar: {
    brandAr: 'وصل شيك',
    privacyBadge: 'محلي 100% — بدون رفع',
    tabInspector: 'فحص الوصل',
    tabBanking: 'حاسبة RIP والعمولات',
    tabLedger: 'سجل التكرار',
    tabGuide: 'إضافة المتصفح',
    entryTitle: 'تحقق من صحة وصل الدفع قبل تأكيد الطلب',
    entrySubtitle:
      'فحص جنائي فوري لوصولات BaridiMob وECCP وSATIM — يكشف تعديلات PDF، أخطاء العمولات، وتكرار الوصل داخل متصفحك فقط.',
    dropTitle: 'اسحب وصل الدفع هنا (PDF أو لقطة شاشة)',
    dropSubtitle: 'أو اضغط Ctrl+V مباشرة للصق صورة من واتساب أو ماسنجر',
    dropButton: 'اختيار ملف وصل (PDF أو صورة)',
    expectedRipLabel: 'رقم RIP الخاص بك للمطابقة (اختياري)',
    expectedRipPlaceholder: '00799999000000020091 أو رقم CCP مثل 200',
    expectedAmountLabel: 'المبلغ المتوقع (دج)',
    expectedAmountPlaceholder: '15000',
    recordReplayLabel: 'حفظ البصمة المشفّرة في سجل منع التكرار المحلي',
    ocrOptionalLabel: 'إرفاق نص OCR يدوياً (اختياري للقطات الشاشة)',
    ocrPlaceholder: 'الصق النص المستخرج من الصورة لفحص الـ RIP والعمولة أيضاً...',
    samplesHeading: 'أو جرّب الفحص فوراً بنموذج اختبار جاهز:',
    sampleCleanBaridi: 'وصل BaridiMob سليم',
    sampleCleanSatim: 'وصل SATIM سليم',
    sampleForgedPdf: 'وصل مزوّر (iLovePDF)',
    sampleSubtleEdit: 'تعديل رقم فقط (خفي)',
    sampleBadRip: 'RIP خاطئ وفوق السقف',
    sampleTamperedPng: 'لقطة شاشة (Photoshop)',
    sampleReplay: 'محاكاة تكرار وصل',
    trust1: 'فحص البايتات الخام PDF وخريطة ELA',
    trust2: 'تدقيق RIP Mod-97 وعمولات بريد الجزائر',
    trust3: 'تشفير محلي 100% — لا يُرفع أي ملف',
    newScanBtn: 'فحص وصل جديد',
    exportJsonBtn: 'تصدير JSON',
    exportProfileBtn: 'بصمة GitHub مجهولة',
    reanalyzeBtn: 'تحديث الفحص',
    findingsTitle: 'التقرير الجنائي التفصيلي',
    receiptSlipTitle: 'بيانات الوصل المستخرجة',
    pdfXrayTitle: 'الأشعة السينية لبنية ملف PDF',
    imageElaTitle: 'الفحص البصري والخريطة الحرارية ELA',
    elaOverlayToggle: 'إظهار طبقة الخريطة الحرارية ELA',
    elaOpacityLabel: 'الشفافية',
    passLabel: 'سليم',
    copyBtn: 'نسخ RIP',
    copySuccess: 'تم النسخ إلى الحافظة',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'متسق وسليم جنائياً',
      NEEDS_MANUAL_CHECK: 'يتطلب مراجعة يدوية',
      SUSPICIOUS: 'مشبوه — تحذير',
      LIKELY_FORGED: 'تزوير أو تكرار مرجّح جداً',
    },
    bankingTitle: 'مدقّق الحسابات البريدية والبنكية الجزائرية',
    bankingSubtitle:
      'تحقق من صحة أي RIP/RIB عبر خوارزمية بنك الجزائر Modulo 97، أو احسب عمولة تحويل BaridiMob الرسمية.',
    ripCardTitle: 'مدقّق رقم RIP / RIB ومحوّل CCP',
    ccpInputLabel: 'أدخل رقم CCP (حتى 10 أرقام) أو RIP/RIB كامل (20 رقماً)',
    ccpInputPlaceholder: '00799999000000020091 أو 200',
    feeCardTitle: 'حاسبة وجدول عمولات BaridiMob الرسمية',
    feeInputLabel: 'المبلغ المحوّل (دج)',
    ledgerTitle: 'سجل منع التكرار المحلي',
    ledgerSubtitle:
      'يُخزّن بصمات SHA-256 مشفّرة وبصمات dHash بصرية فقط داخل متصفحك (بدون أي أسماء أو أرقام RIP) لكشف الوصولات المعاد استخدامها.',
    ledgerEmpty: 'السجل المحلي فارغ حالياً. فعّل خيار الحفظ التلقائي عند فحص وصل.',
    ledgerClearBtn: 'مسح السجل',
    ledgerExportBtn: 'تصدير JSON',
    guideTitle: 'البنية الجنائية وإضافة المتصفح',
    guideSubtitle: 'كيف يعمل WasslCheck محلياً لحماية متجرك في الجزائر على الويب وWhatsApp Web وسطر الأوامر.',
    merchantQuickTitle: 'إعدادات مطابقة التاجر',
  },
  fr: {
    brandAr: 'WasslCheck',
    privacyBadge: '100% Local — Zéro upload',
    tabInspector: 'Inspecteur',
    tabBanking: 'RIP & Frais',
    tabLedger: 'Anti-Rejeu',
    tabGuide: 'Extension & CLI',
    entryTitle: 'Vérifiez vos reçus de paiement avant d’expédier',
    entrySubtitle:
      'Analyse forensique locale des reçus BaridiMob, ECCP et SATIM : structure binaire PDF, commissions Algérie Poste, carte thermique ELA et anti-rejeu.',
    dropTitle: 'Glissez un reçu ici (PDF ou capture d’écran)',
    dropSubtitle: 'Ou faites Ctrl+V pour coller une capture depuis WhatsApp ou Messenger',
    dropButton: 'Choisir un reçu (PDF ou image)',
    expectedRipLabel: 'Votre RIP bénéficiaire (optionnel)',
    expectedRipPlaceholder: '00799999000000020091 ou CCP ex: 200',
    expectedAmountLabel: 'Montant attendu (DZD)',
    expectedAmountPlaceholder: '15000',
    recordReplayLabel: 'Enregistrer l’empreinte salée dans le registre anti-rejeu',
    ocrOptionalLabel: 'Texte OCR optionnel (pour captures d’écran)',
    ocrPlaceholder: 'Collez le texte extrait de la capture pour valider RIP et frais...',
    samplesHeading: 'Ou testez immédiatement avec un spécimen synthétique :',
    sampleCleanBaridi: 'BaridiMob authentique',
    sampleCleanSatim: 'SATIM CIB valide',
    sampleForgedPdf: 'Falsifié (iLovePDF)',
    sampleSubtleEdit: 'Chiffre modifié seul',
    sampleBadRip: 'RIP invalide / hors plafond',
    sampleTamperedPng: 'Capture (Photoshop)',
    sampleReplay: 'Simulation rejeu',
    trust1: 'Inspection PDF brute & carte ELA',
    trust2: 'Clés RIP Mod-97 & barème Algérie Poste',
    trust3: '100% local — aucun fichier envoyé',
    newScanBtn: 'Nouveau reçu',
    exportJsonBtn: 'Exporter JSON',
    exportProfileBtn: 'Profil GitHub anonymisé',
    reanalyzeBtn: 'Ré-analyser',
    findingsTitle: 'Rapport forensique détaillé',
    receiptSlipTitle: 'Données extraites du reçu',
    pdfXrayTitle: 'Structure interne PDF (X-Ray)',
    imageElaTitle: 'Analyse visuelle & Carte thermique ELA',
    elaOverlayToggle: 'Afficher la carte thermique ELA',
    elaOpacityLabel: 'Opacité',
    passLabel: 'Valide',
    copyBtn: 'Copier RIP',
    copySuccess: 'Copié dans le presse-papiers',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'Cohérent & intègre',
      NEEDS_MANUAL_CHECK: 'Vérification manuelle',
      SUSPICIOUS: 'Suspect — Prudence',
      LIKELY_FORGED: 'Falsification / Rejeu probable',
    },
    bankingTitle: 'Validateur RIB / RIP & Barème BaridiMob',
    bankingSubtitle:
      'Vérifiez la clé Modulo 97 Banque d’Algérie de tout RIP/RIB et le barème officiel des commissions BaridiMob.',
    ripCardTitle: 'Validateur RIP / RIB & Convertisseur CCP',
    ccpInputLabel: 'Compte CCP (≤10 chiffres) ou RIP/RIB (20 chiffres)',
    ccpInputPlaceholder: '00799999000000020091 ou 200',
    feeCardTitle: 'Barème officiel des commissions BaridiMob',
    feeInputLabel: 'Montant du virement (DZD)',
    ledgerTitle: 'Registre local anti-rejeu',
    ledgerSubtitle:
      'Conserve uniquement des empreintes SHA-256 salées et dHash visuels (aucune donnée personnelle) dans votre navigateur.',
    ledgerEmpty: 'Le registre est vide. Activez l’enregistrement automatique lors d’un scan.',
    ledgerClearBtn: 'Vider',
    ledgerExportBtn: 'Exporter JSON',
    guideTitle: 'Architecture forensique & Extension',
    guideSubtitle: 'Intégrez WasslCheck dans votre navigateur (WhatsApp Web / Messenger) ou en ligne de commande.',
    merchantQuickTitle: 'Paramètres marchand',
  },
  en: {
    brandAr: 'WasslCheck',
    privacyBadge: '100% Local — Zero Upload',
    tabInspector: 'Inspector',
    tabBanking: 'RIP & Fees',
    tabLedger: 'Replay Ledger',
    tabGuide: 'Extension & CLI',
    entryTitle: 'Verify Algerian payment receipts before you ship',
    entrySubtitle:
      'Instant client-side forensics for BaridiMob, ECCP & SATIM receipts — inspecting raw PDF internals, Mod-97 RIPs, official fees, ELA heatmaps, and replays.',
    dropTitle: 'Drop a payment receipt here (PDF or screenshot)',
    dropSubtitle: 'Or press Ctrl+V to paste a screenshot directly from WhatsApp or Messenger',
    dropButton: 'Choose Receipt (PDF or Image)',
    expectedRipLabel: 'Your Merchant RIP (optional)',
    expectedRipPlaceholder: '00799999000000020091 or CCP e.g. 200',
    expectedAmountLabel: 'Expected Amount (DZD)',
    expectedAmountPlaceholder: '15000',
    recordReplayLabel: 'Record salted fingerprint in local Replay Ledger',
    ocrOptionalLabel: 'Optional OCR text (for screenshot banking checks)',
    ocrPlaceholder: 'Paste text extracted from a screenshot to also verify RIP & fee math...',
    samplesHeading: 'Or test immediately with a synthetic specimen:',
    sampleCleanBaridi: 'Clean BaridiMob PDF',
    sampleCleanSatim: 'Clean SATIM CIB',
    sampleForgedPdf: 'Forged (iLovePDF)',
    sampleSubtleEdit: 'Subtle Number Edit',
    sampleBadRip: 'Invalid RIP / Over-limit',
    sampleTamperedPng: 'Edited (Photoshop)',
    sampleReplay: 'Replay Attack Demo',
    trust1: 'Raw PDF internals & ELA heatmap',
    trust2: 'Mod-97 RIP & Algérie Poste fees',
    trust3: '100% local — zero server upload',
    newScanBtn: 'New Scan',
    exportJsonBtn: 'Export JSON',
    exportProfileBtn: 'PII-Free GitHub Profile',
    reanalyzeBtn: 'Re-analyze',
    findingsTitle: 'Detailed Forensic Report',
    receiptSlipTitle: 'Extracted Receipt Data',
    pdfXrayTitle: 'PDF Structural X-Ray',
    imageElaTitle: 'Visual Forensics & ELA Heatmap',
    elaOverlayToggle: 'Show ELA Heatmap Overlay',
    elaOpacityLabel: 'Opacity',
    passLabel: 'Pass',
    copyBtn: 'Copy RIP',
    copySuccess: 'Copied to clipboard',
    verdictLabels: {
      LIKELY_AUTHENTIC: 'Likely Authentic',
      NEEDS_MANUAL_CHECK: 'Needs Manual Check',
      SUSPICIOUS: 'Suspicious — Caution',
      LIKELY_FORGED: 'Likely Forged / Replayed',
    },
    bankingTitle: 'Algerian CCP / RIP Validator & BaridiMob Fees',
    bankingSubtitle:
      'Validate any 20-digit Algerian RIB/RIP via Bank of Algeria Mod-97 rules and check official BaridiMob transfer commissions.',
    ripCardTitle: 'RIP / RIB Validator & CCP Converter',
    ccpInputLabel: 'CCP Account (1–10 digits) or 20-Digit RIP/RIB',
    ccpInputPlaceholder: '00799999000000020091 or 200',
    feeCardTitle: 'Official BaridiMob P2P Commission Table',
    feeInputLabel: 'Transfer Amount (DZD)',
    ledgerTitle: 'Local Privacy-Preserving Replay Ledger',
    ledgerSubtitle:
      'Stores strictly salted SHA-256 transaction hashes and visual dHashes in localStorage — zero PII.',
    ledgerEmpty: 'Ledger is empty. Enable auto-record while inspecting a receipt.',
    ledgerClearBtn: 'Clear',
    ledgerExportBtn: 'Export JSON',
    guideTitle: '4-Layer Architecture & Browser Extension',
    guideSubtitle: 'Run WasslCheck directly on WhatsApp Web / Messenger or automate verification via CLI.',
    merchantQuickTitle: 'Merchant Cross-Check',
  },
};
