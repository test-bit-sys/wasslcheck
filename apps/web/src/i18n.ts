import type { ForensicVerdict, Locale } from '@wasslcheck/core';

export interface UiStrings {
  brandAr: string;
  privacyBadge: string;
  tabInspector: string;
  tabCheckout: string;
  tabBanking: string;
  tabLedger: string;
  tabGuide: string;
  extractedTextToggle: string;
  checkoutTitle: string;
  checkoutSubtitle: string;
  checkoutBadgeLive: string;
  checkoutFlow1Title: string;
  checkoutFlow1Desc: string;
  checkoutFlow2Title: string;
  checkoutFlow2Desc: string;
  checkoutFlow3Title: string;
  checkoutFlow3Desc: string;
  checkoutStoreTitle: string;
  checkoutDashboardTitle: string;
  checkoutMerchantRipLabel: string;
  checkoutAutoLimitLabel: string;
  checkoutPayBtn: string;
  checkoutCustomBtn: string;
  checkoutCustomLabel: string;
  checkoutProd1Title: string;
  checkoutProd1Desc: string;
  checkoutProd1Tag: string;
  checkoutProd2Title: string;
  checkoutProd2Desc: string;
  checkoutProd2Tag: string;
  checkoutKpiPending: string;
  checkoutKpiConfirmed: string;
  checkoutKpiRejected: string;
  checkoutEmptySessions: string;
  checkoutOpenModalBtn: string;
  checkoutSimNotifyBtn: string;
  checkoutManualApproveBtn: string;
  checkoutNotifyBoxTitle: string;
  checkoutNotifyPlaceholder: string;
  checkoutNotifySendBtn: string;
  checkoutNotifyDebitBtn: string;
  checkoutWebhookTitle: string;
  checkoutWebhookEmpty: string;
  checkoutEmbedTitle: string;
  checkoutEmbedSubtitle: string;
  checkoutModalTitle: string;
  checkoutModalAmountLabel: string;
  checkoutModalOffsetHint: string;
  checkoutModalRipLabel: string;
  checkoutModalUploadTitle: string;
  checkoutModalUploadSub: string;
  checkoutModalQuickTests: string;
  checkoutTestClean: string;
  checkoutTestForged: string;
  checkoutTestWrongRip: string;
  checkoutTestReplay: string;
  checkoutCopyCode: string;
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
    tabCheckout: 'بوابة الدفع الآلي',
    tabBanking: 'حاسبة RIP والعمولات',
    tabLedger: 'سجل التكرار',
    tabGuide: 'الإضافة وCLI',
    extractedTextToggle: 'عرض النص المستخرج من ملف PDF (للتدقيق)',
    checkoutTitle: 'معاينة حيّة لبوابة الدفع الآلي عبر BaridiMob',
    checkoutSubtitle:
      'جرّب دورة الدفع الكاملة داخل متصفحك: توليد مبلغ فريد تلقائياً، فحص وصل الزبون جنائياً، مطابقة إشعار بريد الجزائر (Layer 2)، وإرسال Webhook موقّع بـ HMAC-SHA256.',
    checkoutBadgeLive: 'بيئة معاينة تفاعلية 100%',
    checkoutFlow1Title: '01 / مبلغ فريد',
    checkoutFlow1Desc: 'إضافة فرق رمزي (+11 إلى +99 دج) لربط كل طلب بتحويله بدقة.',
    checkoutFlow2Title: '02 / فحص جنائي فوري',
    checkoutFlow2Desc: 'يرفض الوصل المزوّر أو المكرر أو ذي الـ RIP الخاطئ في أقل من ثانية.',
    checkoutFlow3Title: '03 / إشعار + Webhook',
    checkoutFlow3Desc: 'تأكيد مزدوج عند وصول إشعار بريد الجزائر وإرسال Webhook موقّع.',
    checkoutStoreTitle: 'المتجر التجريبي التفاعلي',
    checkoutDashboardTitle: 'لوحة التاجر وسجل Webhooks المباشر',
    checkoutMerchantRipLabel: 'رقم RIP أو CCP المستلم (للمعاينة)',
    checkoutAutoLimitLabel: 'حد الفتح الفوري بالوصل فقط (دج)',
    checkoutPayBtn: 'ادفع عبر BaridiMob',
    checkoutCustomBtn: 'إنشاء جلسة دفع',
    checkoutCustomLabel: 'أو أنشئ طلباً بمبلغ مخصص (دج)',
    checkoutProd1Title: 'دورة تطوير تطبيقات الويب (DZ Pro)',
    checkoutProd1Desc: 'طلب فوق حد الفتح الفوري — يمر بالفحص الجنائي ثم ينتظر إشعار بريد الجزائر للتأكيد المزدوج 100%.',
    checkoutProd1Tag: 'تأكيد مزدوج (PDF + إشعار)',
    checkoutProd2Title: 'كتاب دليل التجارة الإلكترونية في الجزائر',
    checkoutProd2Desc: 'طلب بقيمة منخفضة (≤ حد الفتح الفوري) — يُفعَّل فوراً عند اجتياز الفحص الجنائي للوصل.',
    checkoutProd2Tag: 'فتح فوري بالوصل السليم',
    checkoutKpiPending: 'قيد الانتظار / فحص',
    checkoutKpiConfirmed: 'مؤكّدة تلقائياً',
    checkoutKpiRejected: 'مرفوضة جنائياً',
    checkoutEmptySessions: 'اضغط «ادفع عبر BaridiMob» على أي منتج لتجربة الجلسة المباشرة ونافذة الدفع.',
    checkoutOpenModalBtn: 'نافذة الدفع',
    checkoutSimNotifyBtn: 'محاكاة إشعار بريد الجزائر',
    checkoutManualApproveBtn: 'اعتماد يدوي',
    checkoutNotifyBoxTitle: 'مُحاكي ومُحلّل إشعارات بريد الجزائر (Layer 2)',
    checkoutNotifyPlaceholder: 'مثال: تم استلام تحويل بريدي موب بمبلغ 2547.00 دج مرجع 88429104',
    checkoutNotifySendBtn: 'إرسال الإشعار',
    checkoutNotifyDebitBtn: 'تجربة إشعار خصم (يُرفض)',
    checkoutWebhookTitle: 'سجل Webhooks الموقّعة (HMAC-SHA256)',
    checkoutWebhookEmpty: 'ستظهر هنا الأحداث الموقّعة بـ X-WasslCheck-Signature فور بدء جلسة دفع.',
    checkoutEmbedTitle: 'ادمج بوابة الدفع في موقعك خلال دقيقتين',
    checkoutEmbedSubtitle: 'يعمل باستضافة ذاتية كاملة على خادمك (Docker / Node.js) مع ودجت JavaScript جاهز وإضافة WooCommerce.',
    checkoutModalTitle: 'إتمام الدفع عبر BaridiMob',
    checkoutModalAmountLabel: 'المبلغ المطلوب تحويله بدقة',
    checkoutModalOffsetHint: 'يتضمن فرقاً رمزياً فريداً للتعرف الآلي على طلبك',
    checkoutModalRipLabel: 'رقم RIP المستلم (بريد الجزائر)',
    checkoutModalUploadTitle: 'ارفع وصل BaridiMob PDF الأصلي (أو اسحبه هنا)',
    checkoutModalUploadSub: 'يمكنك رفع وصل حقيقي أو استخدام أزرار المحاكاة السريعة بالأسفل',
    checkoutModalQuickTests: 'اختبار فوري بنماذج معاينة للجلسة الحالية:',
    checkoutTestClean: 'وصل سليم مطابق',
    checkoutTestForged: 'وصل مزوّر (iLovePDF)',
    checkoutTestWrongRip: 'RIP مستلم خاطئ',
    checkoutTestReplay: 'إعادة استخدام نفس الوصل',
    checkoutCopyCode: 'نسخ الكود',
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
    tabCheckout: 'Paiement Auto',
    tabBanking: 'RIP & Frais',
    tabLedger: 'Anti-Rejeu',
    tabGuide: 'Extension & CLI',
    extractedTextToggle: 'Afficher le texte brut extrait du PDF',
    checkoutTitle: 'Aperçu en direct : Paiement Automatisé BaridiMob',
    checkoutSubtitle:
      'Testez tout le cycle dans votre navigateur : montant unique, analyse forensique du PDF, rapprochement par notification Algérie Poste (Layer 2) et webhooks HMAC-SHA256.',
    checkoutBadgeLive: 'Sandbox Interactive 100% Locale',
    checkoutFlow1Title: '01 / Montant Unique',
    checkoutFlow1Desc: 'Ajoute un décalage (+11 à +99 DZD) pour lier chaque commande au virement.',
    checkoutFlow2Title: '02 / Filtre Forensique',
    checkoutFlow2Desc: 'Rejette immédiatement les reçus falsifiés, rejoués ou mauvais RIP.',
    checkoutFlow3Title: '03 / Signal + Webhook',
    checkoutFlow3Desc: 'Double confirmation par notification bancaire + webhook HMAC signé.',
    checkoutStoreTitle: 'Boutique de démonstration',
    checkoutDashboardTitle: 'Tableau de bord Marchand & Webhooks',
    checkoutMerchantRipLabel: 'RIP / CCP Marchand (Aperçu)',
    checkoutAutoLimitLabel: 'Seuil validation auto PDF seul (DZD)',
    checkoutPayBtn: 'Payer via BaridiMob',
    checkoutCustomBtn: 'Créer une session',
    checkoutCustomLabel: 'Ou créer un montant personnalisé (DZD)',
    checkoutProd1Title: 'Formation Full-Stack Web (DZ Pro)',
    checkoutProd1Desc: 'Au-dessus du seuil auto — valide le PDF puis attend la notification Algérie Poste (100% sûr).',
    checkoutProd1Tag: 'Double confirmation (PDF + Signal)',
    checkoutProd2Title: 'Guide E-Commerce Algérie (PDF)',
    checkoutProd2Desc: 'Petit montant (≤ seuil auto) — débloqué dès validation forensique du reçu PDF.',
    checkoutProd2Tag: 'Validation instantanée',
    checkoutKpiPending: 'En cours',
    checkoutKpiConfirmed: 'Confirmées',
    checkoutKpiRejected: 'Rejetées',
    checkoutEmptySessions: 'Cliquez sur « Payer via BaridiMob » pour ouvrir le widget et tester le flux complet.',
    checkoutOpenModalBtn: 'Ouvrir Widget',
    checkoutSimNotifyBtn: 'Simuler Notif Algérie Poste',
    checkoutManualApproveBtn: 'Approuver',
    checkoutNotifyBoxTitle: 'Simulateur de notification Algérie Poste (Layer 2)',
    checkoutNotifyPlaceholder: 'Ex: Vous avez reçu un virement BaridiMob de 2547.00 DZD. Réf: 88429104',
    checkoutNotifySendBtn: 'Injecter le signal',
    checkoutNotifyDebitBtn: 'Tester un débit (ignoré)',
    checkoutWebhookTitle: 'Journal des Webhooks signés (HMAC-SHA256)',
    checkoutWebhookEmpty: 'Les événements signés X-WasslCheck-Signature apparaîtront ici en direct.',
    checkoutEmbedTitle: 'Intégrez le Checkout sur votre site en 2 minutes',
    checkoutEmbedSubtitle: 'Auto-hébergé sur votre serveur (Docker / Node.js) avec widget JS isolé et plugin WooCommerce.',
    checkoutModalTitle: 'Paiement via BaridiMob',
    checkoutModalAmountLabel: 'Montant exact à transférer',
    checkoutModalOffsetHint: 'Inclut un décalage unique pour identifier votre commande automatiquement',
    checkoutModalRipLabel: 'RIP Bénéficiaire (Algérie Poste)',
    checkoutModalUploadTitle: 'Importez votre reçu PDF BaridiMob original',
    checkoutModalUploadSub: 'Testez un vrai PDF ou cliquez sur un scénario de simulation ci-dessous',
    checkoutModalQuickTests: 'Tester instantanément sur cette session :',
    checkoutTestClean: 'Reçu valide exact',
    checkoutTestForged: 'Falsifié (iLovePDF)',
    checkoutTestWrongRip: 'Mauvais RIP',
    checkoutTestReplay: 'Rejeu même reçu',
    checkoutCopyCode: 'Copier le code',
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
    tabCheckout: 'Auto Checkout',
    tabBanking: 'RIP & Fees',
    tabLedger: 'Replay Ledger',
    tabGuide: 'Extension & CLI',
    extractedTextToggle: 'View extracted raw PDF text lines',
    checkoutTitle: 'Live Preview: Self-Hosted BaridiMob Auto Checkout',
    checkoutSubtitle:
      'Experience the full zero-API BaridiMob flow directly in your browser: unique dinar offsets, instant forensic PDF verification, Layer-2 Algérie Poste credit matching & HMAC-SHA256 webhooks.',
    checkoutBadgeLive: '100% Interactive Sandbox',
    checkoutFlow1Title: '01 / Unique Amount',
    checkoutFlow1Desc: 'Allocates a +11..+99 DZD offset to match every order deterministically.',
    checkoutFlow2Title: '02 / Forensic Gate',
    checkoutFlow2Desc: 'Blocks tampered PDFs, wrong RIPs, fee errors & replayed receipts instantly.',
    checkoutFlow3Title: '03 / Signal + Webhook',
    checkoutFlow3Desc: 'Dual-confirms on Algérie Poste credit alert and fires an HMAC webhook.',
    checkoutStoreTitle: 'Interactive Demo Storefront',
    checkoutDashboardTitle: 'Live Merchant Dashboard & Webhooks',
    checkoutMerchantRipLabel: 'Merchant RIP or CCP (Preview)',
    checkoutAutoLimitLabel: 'PDF-Only Instant Limit (DZD)',
    checkoutPayBtn: 'Pay with BaridiMob',
    checkoutCustomBtn: 'Create Session',
    checkoutCustomLabel: 'Or create a custom amount order (DZD)',
    checkoutProd1Title: 'Full-Stack Web Engineering Course',
    checkoutProd1Desc: 'Above instant limit — passes forensic PDF check, then awaits Layer-2 Algérie Poste notification.',
    checkoutProd1Tag: 'Dual Confirm (PDF + Signal)',
    checkoutProd2Title: 'Algerian E-Commerce Playbook (PDF)',
    checkoutProd2Desc: 'Micro-order (≤ instant limit) — unlocks immediately when the clean BaridiMob PDF passes forensics.',
    checkoutProd2Tag: 'Instant PDF Unlock',
    checkoutKpiPending: 'Active / Review',
    checkoutKpiConfirmed: 'Confirmed',
    checkoutKpiRejected: 'Rejected',
    checkoutEmptySessions: 'Click "Pay with BaridiMob" on any product to launch the live widget and watch sessions update here.',
    checkoutOpenModalBtn: 'Open Modal',
    checkoutSimNotifyBtn: 'Simulate Algérie Poste Alert',
    checkoutManualApproveBtn: 'Approve',
    checkoutNotifyBoxTitle: 'Layer-2 Algérie Poste Notification Tester',
    checkoutNotifyPlaceholder: 'e.g. Received a BaridiMob transfer of 2547.00 DZD. Ref: 88429104',
    checkoutNotifySendBtn: 'Inject Signal',
    checkoutNotifyDebitBtn: 'Test Outgoing Debit (Ignored)',
    checkoutWebhookTitle: 'Live Signed Webhook Stream (HMAC-SHA256)',
    checkoutWebhookEmpty: 'Signed X-WasslCheck-Signature webhook payloads will stream here in real time.',
    checkoutEmbedTitle: 'Deploy on Your Site in 2 Minutes',
    checkoutEmbedSubtitle: '100% self-hosted via Docker or Node.js — includes Shadow-DOM widget & WordPress WooCommerce gateway.',
    checkoutModalTitle: 'Complete BaridiMob Payment',
    checkoutModalAmountLabel: 'Exact Amount to Transfer',
    checkoutModalOffsetHint: 'Includes a unique dinar offset to match your order automatically',
    checkoutModalRipLabel: 'Recipient RIP (Algérie Poste)',
    checkoutModalUploadTitle: 'Upload original BaridiMob PDF receipt',
    checkoutModalUploadSub: 'Drop a real PDF or trigger an instant sandbox scenario below',
    checkoutModalQuickTests: 'Instant sandbox scenarios for this session:',
    checkoutTestClean: 'Valid Matching PDF',
    checkoutTestForged: 'Forged (iLovePDF)',
    checkoutTestWrongRip: 'Wrong Recipient RIP',
    checkoutTestReplay: 'Replay Same Receipt',
    checkoutCopyCode: 'Copy Code',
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
