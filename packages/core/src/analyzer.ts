import {
  compareMerchantRip,
  validateBaridiMobTransfer,
  validateRibOrRip,
} from './dz-banking.js';
import { detectImageFormat, inspectImageForensics } from './image-forensics.js';
import { inspectPdfForensics, isPdfBytes, normalizeFontFamily } from './pdf-forensics.js';
import { BUILTIN_RECEIPT_PROFILES } from './profiles.js';
import { parseAlgerianReceiptText } from './receipt-parser.js';
import { checkAndRecordReplay, sha256Hex } from './replay-guard.js';
import type {
  AnalyzeOptions,
  BaridiMobFeeValidation,
  ExtractedReceiptFields,
  ForensicFinding,
  ForensicReport,
  ForensicVerdict,
  ImageForensicInspection,
  LocalizedText,
  PdfForensicInspection,
  ReceiptInput,
  ReceiptProfile,
  ReplayCheckResult,
  RipValidationResult,
} from './types.js';

export const ENGINE_VERSION = '0.1.0';

const SAFETY_NOTICE: LocalizedText = {
  ar: 'تنبيه مهني: WasslCheck خط دفاع جنائي أول يعمل محلياً لفرز الوصولات وكشف التزوير والتكرار، لكنه لا يغني عن التحقق من وصول الرصيد الفعلي داخل تطبيق BaridiMob أو ECCP في المبالغ المتوسطة والكبيرة.',
  fr: "Note de sécurité : WasslCheck est une première ligne d'analyse forensique locale. Pour les montants importants, vérifiez toujours la réception réelle des fonds dans votre application BaridiMob ou ECCP.",
  en: 'Security notice: WasslCheck is a local-first forensic triage layer. For medium and high-value transfers, always confirm settled funds directly inside your BaridiMob or ECCP account.',
};

function selectMatchingProfile(
  fields: ExtractedReceiptFields,
  profiles: ReadonlyArray<ReceiptProfile>
): ReceiptProfile | null {
  if (fields.issuer === 'unknown') return null;
  const exact = profiles.find(
    (p) => p.issuer === fields.issuer && p.operationType === fields.operationType
  );
  if (exact) return exact;
  return profiles.find((p) => p.issuer === fields.issuer) ?? null;
}

function detectTabularFieldGeometryAnomalies(pdf: PdfForensicInspection): {
  misalignedX: Array<{ label: string; value: string; x: number; expectedX: number; deltaPt: number }>;
  misalignedBaseline: Array<{ label: string; value: string; deltaY: number }>;
  fontSizeMismatches: Array<{ label: string; value: string; fontSize: number; expectedSize: number }>;
} {
  const labelPattern =
    /^(?:amount|montant|operation\s+date|date(?:\s+et\s+heure)?|recipient|destinataire|b[eé]n[eé]ficiaire|operation\s+type|type(?:\s+d['’]?op[eé]ration|\s+op[eé]ration)?|external\s+id|id(?:entifiant)?(?:\s+externe|\s+de\s+transaction)?|frais(?:\s+de\s+virement)?)\s*:?$/i;

  const positioned = pdf.textRuns.filter(
    (r) => typeof r.x === 'number' && typeof r.y === 'number' && r.text.trim().length > 0
  );
  if (positioned.length < 6) {
    return { misalignedX: [], misalignedBaseline: [], fontSizeMismatches: [] };
  }

  const pairs: Array<{ labelRun: typeof positioned[number]; valueRun: typeof positioned[number] }> = [];
  for (const run of positioned) {
    if (!labelPattern.test(run.text.trim())) continue;
    // Find nearest value run to the right on the same visual row (within +/- 5pt Y)
    const candidates = positioned
      .filter(
        (other) =>
          other !== run &&
          (other.x as number) > (run.x as number) + 20 &&
          Math.abs((other.y as number) - (run.y as number)) <= 5.5
      )
      .sort((a, b) => (a.x as number) - (b.x as number));
    if (candidates.length > 0) {
      pairs.push({ labelRun: run, valueRun: candidates[0] });
    }
  }

  if (pairs.length < 3) {
    return { misalignedX: [], misalignedBaseline: [], fontSizeMismatches: [] };
  }

  const sortedXs = pairs.map((p) => p.valueRun.x as number).sort((a, b) => a - b);
  const medianX = sortedXs[Math.floor(sortedXs.length / 2)];

  const sizes = pairs
    .map((p) => p.valueRun.fontSize)
    .filter((s): s is number => typeof s === 'number' && s > 0)
    .sort((a, b) => a - b);
  const medianSize = sizes.length >= 3 ? sizes[Math.floor(sizes.length / 2)] : null;

  const yDeltas = pairs
    .map((p) => Math.abs((p.valueRun.y as number) - (p.labelRun.y as number)))
    .sort((a, b) => a - b);
  const medianYDelta = yDeltas[Math.floor(yDeltas.length / 2)];

  const misalignedX: Array<{ label: string; value: string; x: number; expectedX: number; deltaPt: number }> = [];
  const misalignedBaseline: Array<{ label: string; value: string; deltaY: number }> = [];
  const fontSizeMismatches: Array<{ label: string; value: string; fontSize: number; expectedSize: number }> = [];

  for (const { labelRun, valueRun } of pairs) {
    const dx = Math.abs((valueRun.x as number) - medianX);
    if (dx > 1.8) {
      misalignedX.push({
        label: labelRun.text.trim(),
        value: valueRun.text.trim(),
        x: Number((valueRun.x as number).toFixed(2)),
        expectedX: Number(medianX.toFixed(2)),
        deltaPt: Number(dx.toFixed(2)),
      });
    }

    const dy = Math.abs((valueRun.y as number) - (labelRun.y as number));
    if (medianYDelta <= 0.8 && dy > 1.6) {
      misalignedBaseline.push({
        label: labelRun.text.trim(),
        value: valueRun.text.trim(),
        deltaY: Number(dy.toFixed(2)),
      });
    }

    if (
      medianSize !== null &&
      typeof valueRun.fontSize === 'number' &&
      Math.abs(valueRun.fontSize - medianSize) >= 0.4
    ) {
      fontSizeMismatches.push({
        label: labelRun.text.trim(),
        value: valueRun.text.trim(),
        fontSize: valueRun.fontSize,
        expectedSize: medianSize,
      });
    }
  }

  return { misalignedX, misalignedBaseline, fontSizeMismatches };
}

function detectAmountFontAnomaly(
  pdf: PdfForensicInspection,
  fields: ExtractedReceiptFields
): { anomalous: boolean; amountFont?: string; dominantFont?: string } {
  if (!fields.amountRaw || pdf.textRuns.length < 4) return { anomalous: false };

  const resolveFamily = (alias: string): string => {
    const baseFont = pdf.fontAliasMap[alias] ?? alias;
    return normalizeFontFamily(baseFont);
  };

  const familyCounts = new Map<string, number>();
  for (const run of pdf.textRuns) {
    if (!run.font) continue;
    const fam = resolveFamily(run.font);
    familyCounts.set(fam, (familyCounts.get(fam) ?? 0) + 1);
  }
  if (familyCounts.size <= 1) return { anomalous: false };

  // Find dominant receipt font family
  let dominantFont = '';
  let maxCount = 0;
  for (const [fam, count] of familyCounts.entries()) {
    if (count > maxCount) {
      dominantFont = fam;
      maxCount = count;
    }
  }

  const amountDigits = fields.amountRaw.replace(/[^\d]/g, '').slice(0, 6);
  if (!amountDigits) return { anomalous: false };

  // Flag if the run containing the amount injects a completely different font family (e.g. Courier inside a Helvetica receipt)
  const amountRun = pdf.textRuns.find(
    (r) =>
      r.font &&
      r.text.replace(/[^\d]/g, '').includes(amountDigits) &&
      /(?:DZD|DA|دج|\d{3,})/i.test(r.text)
  );
  if (!amountRun?.font) return { anomalous: false };

  const amountFamily = resolveFamily(amountRun.font);
  const amountFamCount = familyCounts.get(amountFamily) ?? 0;
  const isRogueFamily = amountFamCount <= 2 && maxCount >= 4 && amountFamily !== dominantFont;

  return {
    anomalous: isRogueFamily,
    amountFont: pdf.fontAliasMap[amountRun.font] ?? amountRun.font,
    dominantFont,
  };
}

function buildSummary(verdict: ForensicVerdict, score: number): LocalizedText {
  switch (verdict) {
    case 'LIKELY_AUTHENTIC':
      return {
        ar: `درجة الثقة ${score}/100 — لم تُرصد مؤشرات تزوير هيكلية أو حسابية. الوصل متسق مع المعايير الجزائرية.`,
        fr: `Score de confiance ${score}/100 — Aucune anomalie structurelle ou mathématique détectée. Le reçu est cohérent.`,
        en: `Trust score ${score}/100 — No structural, visual, or banking-math tampering indicators detected.`,
      };
    case 'NEEDS_MANUAL_CHECK':
      return {
        ar: `درجة الثقة ${score}/100 — توجد ملاحظات تتطلب مراجعة يدوية أو تأكيد الرصيد داخل تطبيق BaridiMob قبل تسليم الطلب.`,
        fr: `Score de confiance ${score}/100 — Des points d'attention nécessitent une vérification manuelle du solde avant livraison.`,
        en: `Trust score ${score}/100 — Minor warnings detected; manually verify funds in your account before fulfilling.`,
      };
    case 'SUSPICIOUS':
      return {
        ar: `درجة الثقة ${score}/100 — تحذير! تم رصد مؤشرات قوية على تعديل أو عدم تطابق في الوصل. لا تعتمد عليه دون تحقق مباشر من حسابك.`,
        fr: `Score de confiance ${score}/100 — Attention ! Plusieurs indices forts de modification ou d'incohérence détectés.`,
        en: `Trust score ${score}/100 — Warning! Strong tampering or inconsistency indicators detected. Do not trust without live ledger check.`,
      };
    case 'LIKELY_FORGED':
      return {
        ar: `درجة الثقة ${score}/100 — خطر مرتفع جداً! تم رصد أدلة جنائية حاسمة على التزوير أو إعادة استخدام الوصل.`,
        fr: `Score de confiance ${score}/100 — Risque critique ! Preuves forensiques majeures de falsification ou de réutilisation détectées.`,
        en: `Trust score ${score}/100 — Critical risk! Decisive forensic evidence of forgery or receipt replay detected.`,
      };
  }
}

function classifyVerdict(score: number, findings: ForensicFinding[]): ForensicVerdict {
  const hasCritical = findings.some((f) => f.severity === 'critical');
  if (score < 40 || (hasCritical && score < 55)) {
    return 'LIKELY_FORGED';
  }
  if (score < 68 || hasCritical) {
    return 'SUSPICIOUS';
  }
  if (score < 85) {
    return 'NEEDS_MANUAL_CHECK';
  }
  return 'LIKELY_AUTHENTIC';
}

/**
 * Analyze an Algerian payment receipt (PDF or Screenshot Image) 100% locally.
 */
export async function analyzeReceipt(
  input: ReceiptInput,
  options: AnalyzeOptions = {}
): Promise<ForensicReport> {
  const now = options.now ?? new Date();
  const fileName = input.fileName ?? 'receipt';
  const fileSha256 = await sha256Hex(input.bytes);
  const findings: ForensicFinding[] = [];

  const isPdf =
    isPdfBytes(input.bytes) ||
    input.mimeType === 'application/pdf' ||
    fileName.toLowerCase().endsWith('.pdf');
  const imgFormat = isPdf ? 'unknown' : detectImageFormat(input.bytes);
  const fileType: 'pdf' | 'image' | 'unknown' = isPdf
    ? 'pdf'
    : imgFormat !== 'unknown' || Boolean(input.rgba)
      ? 'image'
      : 'unknown';

  let pdfInspection: PdfForensicInspection | null = null;
  let imageInspection: ImageForensicInspection | null = null;
  let combinedText = input.ocrText ?? '';

  // =========================================================================
  // LAYER 1: PDF STRUCTURAL & METADATA FORENSICS
  // =========================================================================
  if (fileType === 'pdf') {
    pdfInspection = await inspectPdfForensics(input.bytes);
    if (pdfInspection.extractedText.trim().length > 0) {
      combinedText = `${pdfInspection.extractedText}\n${combinedText}`.trim();
    }

    // 1.1 Known PDF editor software in /Producer, /Creator, or XMP
    if (pdfInspection.matchedEditorSignatures.length > 0) {
      const editors = pdfInspection.matchedEditorSignatures.join(', ');
      findings.push({
        code: 'PDF_EDITOR_SIGNATURE',
        severity: 'critical',
        category: 'metadata',
        penalty: 42,
        title: {
          ar: `بصمة برنامج تعديل PDF: ${editors}`,
          fr: `Signature d'éditeur PDF détectée : ${editors}`,
          en: `PDF editor signature detected: ${editors}`,
        },
        detail: {
          ar: `الوصولات الرسمية من بريد الجزائر وSATIM لا تُولَّد عبر برامج تعديل أو تصميم مثل (${editors}). هذا مؤشر حاسم على التعديل أو التزوير.`,
          fr: `Les reçus officiels d'Algérie Poste / SATIM ne sont jamais générés par (${editors}). Indice majeur de falsification.`,
          en: `Official Algérie Poste / SATIM PDF receipts are never produced by consumer editors (${editors}).`,
        },
        evidence: {
          editors: pdfInspection.matchedEditorSignatures,
          producer: pdfInspection.producer ?? '',
          creator: pdfInspection.creator ?? '',
          xmpCreatorTool: pdfInspection.xmpCreatorTool ?? '',
        },
      });
    } else if (pdfInspection.producer || pdfInspection.creator) {
      findings.push({
        code: 'PDF_PRODUCER_CLEAN',
        severity: 'pass',
        category: 'metadata',
        penalty: 0,
        title: {
          ar: 'مولّد PDF خالٍ من بصمات برامج التعديل المعروفة',
          fr: 'Producteur PDF sans signature d’éditeur suspect',
          en: 'PDF producer has no known consumer editor signatures',
        },
        detail: {
          ar: `المولّد المسجل داخل الملف: ${pdfInspection.producer ?? pdfInspection.creator}.`,
          fr: `Producteur enregistré : ${pdfInspection.producer ?? pdfInspection.creator}.`,
          en: `Recorded PDF generator: ${pdfInspection.producer ?? pdfInspection.creator}.`,
        },
        evidence: {
          producer: pdfInspection.producer ?? '',
          creator: pdfInspection.creator ?? '',
        },
      });
    }

    // 1.2 Incremental updates (multiple %%EOF / startxref revisions)
    if (pdfInspection.hasIncrementalUpdates) {
      findings.push({
        code: 'PDF_INCREMENTAL_UPDATE',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 25,
        title: {
          ar: `تم حفظ ملف PDF على عدة مراحل (${pdfInspection.eofCount} مراجعات %%EOF)`,
          fr: `Mises à jour incrémentales détectées (${pdfInspection.eofCount} marqueurs %%EOF)`,
          en: `Incremental PDF revisions detected (${pdfInspection.eofCount} %%EOF markers)`,
        },
        detail: {
          ar: 'الوصولات الأصلية تُحفظ في تمريرة واحدة (%%EOF واحد). وجود مراجعات متعددة يعني أن الملف فُتح وعُدّل وأُعيد حفظه لاحقاً.',
          fr: 'Un reçu original est généré en une seule passe. Plusieurs %%EOF indiquent une réécriture post-génération.',
          en: 'Genuine server-generated receipts have a single %%EOF trailer. Multiple revisions strongly indicate post-creation editing.',
        },
        evidence: {
          eofCount: pdfInspection.eofCount,
          startXrefCount: pdfInspection.startXrefCount,
        },
      });
    } else {
      findings.push({
        code: 'PDF_SINGLE_REVISION',
        severity: 'pass',
        category: 'pdf_structure',
        penalty: 0,
        title: {
          ar: 'بنية حفظ واحدة سليمة (بدون تعديلات لاحقة)',
          fr: 'Structure PDF en une seule révision',
          en: 'Single-pass PDF revision structure intact',
        },
        detail: {
          ar: 'الملف يحتوي على نقطة نهاية واحدة %%EOF بدون طبقات تعديل إضافية.',
          fr: 'Le fichier contient un seul marqueur %%EOF sans révision ajoutée.',
          en: 'The PDF contains a single %%EOF trailer with no incremental revision layers.',
        },
      });
    }

    // 1.3 Whiteout cover-up rectangles (erasing old numbers with white boxes)
    if (pdfInspection.whiteoutBoxes.length > 0) {
      findings.push({
        code: 'PDF_WHITEOUT_COVERUP',
        severity: 'critical',
        category: 'pdf_structure',
        penalty: 38,
        title: {
          ar: `رصد ${pdfInspection.whiteoutBoxes.length} مربع(ات) تغطية بيضاء فوق النصوص!`,
          fr: `${pdfInspection.whiteoutBoxes.length} rectangle(s) de masquage blanc détecté(s) !`,
          en: `${pdfInspection.whiteoutBoxes.length} whiteout cover-up rectangle(s) detected!`,
        },
        detail: {
          ar: 'تعتمد أدوات تزوير PDF مثل iLovePDF وSejda على رسم مستطيل أبيض لتغطية المبلغ أو التاريخ الأصلي ثم كتابة رقم جديد فوقه.',
          fr: 'Les éditeurs PDF masquent souvent les anciens chiffres avec un rectangle blanc avant d’écrire un faux montant par-dessus.',
          en: 'PDF editors frequently paint opaque white boxes over original receipt figures before drawing forged text on top.',
        },
        evidence: {
          whiteoutCount: pdfInspection.whiteoutBoxes.length,
        },
      });
    }

    // 1.4 Annotations / FreeText overlays
    if (pdfInspection.freeTextAnnotationCount > 0 || pdfInspection.annotationCount > 0) {
      findings.push({
        code: 'PDF_ANNOTATION_OVERLAY',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 24,
        title: {
          ar: `وجود طبقات تعليقات أو نصوص حرة مضافة (${pdfInspection.annotationCount})`,
          fr: `Annotations ou zones FreeText ajoutées (${pdfInspection.annotationCount})`,
          en: `PDF annotations / FreeText overlays detected (${pdfInspection.annotationCount})`,
        },
        detail: {
          ar: 'الوصولات البنكية والبريدية الرسمية لا تحتوي على تعليقات (Annotations/FreeText)؛ تُستخدم هذه الطبقة لوضع أرقام مزيفة فوق الوصل.',
          fr: 'Les reçus bancaires officiels ne contiennent pas d’annotations FreeText superposées.',
          en: 'Official bank/postal receipts do not contain FreeText/Stamp annotations overlaid on the document.',
        },
        evidence: {
          annotationCount: pdfInspection.annotationCount,
          freeTextCount: pdfInspection.freeTextAnnotationCount,
        },
      });
    }

    // 1.5 CreationDate vs ModDate delta
    if (pdfInspection.dateDeltaSeconds !== null && Math.abs(pdfInspection.dateDeltaSeconds) > 120) {
      const minutes = Math.round(Math.abs(pdfInspection.dateDeltaSeconds) / 60);
      findings.push({
        code: 'PDF_MODDATE_MISMATCH',
        severity: 'high',
        category: 'metadata',
        penalty: 22,
        title: {
          ar: `تاريخ تعديل الملف يختلف عن تاريخ إنشائه بفارق ${minutes} دقيقة`,
          fr: `Date de modification décalée de ${minutes} min par rapport à la création`,
          en: `PDF ModDate differs from CreationDate by ${minutes} minute(s)`,
        },
        detail: {
          ar: `تاريخ الإنشاء (${pdfInspection.creationDateIso}) يختلف عن آخر تعديل (${pdfInspection.modDateIso})، ما يشير إلى تعديل الملف بعد تحميله.`,
          fr: `Créé le ${pdfInspection.creationDateIso}, modifié le ${pdfInspection.modDateIso}.`,
          en: `Created at ${pdfInspection.creationDateIso}, modified at ${pdfInspection.modDateIso}.`,
        },
        evidence: {
          creationDate: pdfInspection.creationDateIso ?? '',
          modDate: pdfInspection.modDateIso ?? '',
          deltaSeconds: pdfInspection.dateDeltaSeconds,
        },
      });
    }

    // 1.6 Excessive font families (rogue font injection)
    if (pdfInspection.uniqueFontFamilies.length > 4) {
      findings.push({
        code: 'PDF_EXCESSIVE_FONTS',
        severity: 'medium',
        category: 'pdf_structure',
        penalty: 12,
        title: {
          ar: `عدد خطوط غير معتاد داخل الوصل (${pdfInspection.uniqueFontFamilies.length} عائلات خطوط)`,
          fr: `Nombre inhabituel de polices (${pdfInspection.uniqueFontFamilies.length} familles)`,
          en: `Unusual number of font families (${pdfInspection.uniqueFontFamilies.length})`,
        },
        detail: {
          ar: `الخطوط المرصودة: ${pdfInspection.uniqueFontFamilies.join(', ')}. الوصولات الأصلية تستخدم عادةً 1 إلى 3 خطوط فقط.`,
          fr: `Polices détectées : ${pdfInspection.uniqueFontFamilies.join(', ')}.`,
          en: `Detected fonts: ${pdfInspection.uniqueFontFamilies.join(', ')}. Genuine receipts typically use 1–3 font families.`,
        },
        evidence: {
          fonts: pdfInspection.uniqueFontFamilies,
        },
      });
    }

    // 1.7 Duplicate font subsets of the exact same style (tell-tale of editing a single number in-place!)
    if (pdfInspection.duplicateFontSubsets.length > 0) {
      findings.push({
        code: 'PDF_DUPLICATE_FONT_SUBSET',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 28,
        title: {
          ar: 'حقن نسخة فرعية ثانية من نفس الخط داخل الملف (مؤشر تعديل رقم واحد)',
          fr: 'Double sous-ensemble de la même police détecté (édition ciblée d’un chiffre)',
          en: 'Duplicate font subset injected for the same typeface style',
        },
        detail: {
          ar: `تم رصد أكثر من نسخة فرعية لنفس الخط (${pdfInspection.duplicateFontSubsets.join('؛ ')}). يحدث هذا غالباً عندما يفتح شخص وصلاً أصلياً ويعدّل المبلغ أو التاريخ فقط.`,
          fr: `Plusieurs sous-ensembles pour la même police (${pdfInspection.duplicateFontSubsets.join('; ')}) — signature classique d’une modification de montant.`,
          en: `Multiple font objects share the same typeface style (${pdfInspection.duplicateFontSubsets.join('; ')}), a classic artifact of in-place number editing.`,
        },
        evidence: {
          duplicateSubsets: pdfInspection.duplicateFontSubsets,
        },
      });
    }

    // 1.8 Tabular X-column alignment, Y-baseline, and font-size drift checks (catches subtle number-only edits!)
    const geom = detectTabularFieldGeometryAnomalies(pdfInspection);
    if (geom.misalignedX.length > 0) {
      const first = geom.misalignedX[0];
      findings.push({
        code: 'PDF_VALUE_COLUMN_MISALIGNMENT',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 26,
        title: {
          ar: `انحراف أفقي في خانة «${first.label}» بمقدار ${first.deltaPt}pt عن عمود القيم`,
          fr: `Décalage horizontal sur « ${first.label} » (${first.deltaPt}pt hors colonne)`,
          en: `Horizontal column shift on "${first.label}" (${first.deltaPt}pt off value column)`,
        },
        detail: {
          ar: `القيمة (${first.value}) تبدأ عند X=${first.x} بينما بقية قيم الوصل مصطفّة بدقة عند X=${first.expectedX}. يشير هذا بقوة إلى استبدال الرقم يدوياً.`,
          fr: `La valeur (${first.value}) est placée à X=${first.x} au lieu de X=${first.expectedX} comme les autres champs.`,
          en: `Value "${first.value}" starts at X=${first.x} instead of the aligned column X=${first.expectedX}, strongly indicating manual in-place replacement.`,
        },
        evidence: {
          field: first.label,
          value: first.value,
          x: first.x,
          expectedX: first.expectedX,
          deltaPt: first.deltaPt,
        },
      });
    }

    if (geom.misalignedBaseline.length > 0) {
      const first = geom.misalignedBaseline[0];
      findings.push({
        code: 'PDF_BASELINE_MISALIGNMENT',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 22,
        title: {
          ar: `انحراف خط الأساس (Baseline) في خانة «${first.label}» بمقدار ${first.deltaY}pt`,
          fr: `Décalage vertical (baseline) sur « ${first.label} » (${first.deltaY}pt)`,
          en: `Vertical baseline shift on "${first.label}" (${first.deltaY}pt off label row)`,
        },
        detail: {
          ar: `القيمة (${first.value}) غير مصطفّة عمودياً مع التسمية المقابلة لها بخلاف بقية سطور الوصل.`,
          fr: `La valeur (${first.value}) n’est pas alignée sur la ligne de base de son libellé.`,
          en: `Value "${first.value}" sits off the vertical baseline of its label compared to other aligned rows.`,
        },
        evidence: {
          field: first.label,
          value: first.value,
          deltaY: first.deltaY,
        },
      });
    }

    if (geom.fontSizeMismatches.length > 0) {
      const first = geom.fontSizeMismatches[0];
      findings.push({
        code: 'PDF_VALUE_FONTSIZE_MISMATCH',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 24,
        title: {
          ar: `اختلاف حجم الخط في خانة «${first.label}» (${first.fontSize}pt مقابل ${first.expectedSize}pt)`,
          fr: `Taille de police incohérente sur « ${first.label} » (${first.fontSize}pt vs ${first.expectedSize}pt)`,
          en: `Font size mismatch on "${first.label}" (${first.fontSize}pt vs ${first.expectedSize}pt)`,
        },
        detail: {
          ar: `جميع القيم في وصل BaridiMob تستخدم نفس حجم الخط (${first.expectedSize}pt)؛ اختلاف حجم «${first.value}» مؤشر قوي على التعديل.`,
          fr: `Toutes les valeurs utilisent ${first.expectedSize}pt ; « ${first.value} » est rendu en ${first.fontSize}pt.`,
          en: `Receipt value rows normally share an identical font size (${first.expectedSize}pt); "${first.value}" renders at ${first.fontSize}pt.`,
        },
        evidence: {
          field: first.label,
          value: first.value,
          fontSize: first.fontSize,
          expectedSize: first.expectedSize,
        },
      });
    }

    // 1.9 DIY / Browser Print-to-PDF generators or stripped metadata (common when trying to hide edits!)
    if (pdfInspection.matchedDiyGeneratorSignatures.length > 0) {
      const tools = pdfInspection.matchedDiyGeneratorSignatures.join(', ');
      findings.push({
        code: 'PDF_DIY_OR_PRINT_GENERATOR',
        severity: 'high',
        category: 'metadata',
        penalty: 30,
        title: {
          ar: `تم توليد أو إعادة تصدير الملف بأداة غير رسمية: ${tools}`,
          fr: `PDF généré ou ré-exporté via un outil non officiel : ${tools}`,
          en: `PDF generated or re-exported with non-official tool: ${tools}`,
        },
        detail: {
          ar: `الوصولات الأصلية لـ BaridiMob لا تُولَّد عبر الطباعة من المتصفح أو سكربتات (${tools})؛ غالباً تُستخدم هذه الأدوات لإعادة طباعة وصل معدّل وإخفاء أثر التعديل.`,
          fr: `Les reçus officiels ne sont jamais produits par (${tools}) ; ces outils servent souvent à aplatir un reçu falsifié.`,
          en: `Genuine BaridiMob receipts are not created via browser Print-to-PDF or DIY scripts (${tools}), which are often used to flatten forged PDFs.`,
        },
        evidence: {
          generators: pdfInspection.matchedDiyGeneratorSignatures,
        },
      });
    } else if (!pdfInspection.producer && !pdfInspection.creator && !pdfInspection.creationDateRaw) {
      findings.push({
        code: 'PDF_METADATA_STRIPPED',
        severity: 'medium',
        category: 'metadata',
        penalty: 18,
        title: {
          ar: 'البيانات الوصفية لملف PDF محذوفة بالكامل (/Producer و/CreationDate فارغة)',
          fr: 'Métadonnées PDF entièrement supprimées (/Producer et /CreationDate absents)',
          en: 'PDF metadata completely stripped (/Producer and /CreationDate missing)',
        },
        detail: {
          ar: 'الوصولات الأصلية الصادرة من خوادم الدفع تحتوي عادةً على بيانات المولّد وتاريخ الإنشاء؛ مسحها بالكامل قد يكون محاولة لإخفاء أداة التعديل.',
          fr: 'Les reçus serveur incluent normalement un producteur et une date de création ; leur suppression totale est suspecte.',
          en: 'Server-generated receipts normally include generator metadata and timestamps; completely stripped metadata is a common anti-forensic tactic.',
        },
      });
    }
  }

  // =========================================================================
  // LAYER 3: IMAGE / SCREENSHOT FORENSICS
  // =========================================================================
  if (fileType === 'image') {
    imageInspection = inspectImageForensics(input.bytes, input.rgba);

    // 3.1 Photoshop IRB / Editor Software tags
    if (imageInspection.hasPhotoshopIrb || imageInspection.matchedEditorSignatures.length > 0) {
      const editors =
        imageInspection.matchedEditorSignatures.length > 0
          ? imageInspection.matchedEditorSignatures.join(', ')
          : 'Adobe Photoshop (APP13/8BIM)';
      findings.push({
        code: 'IMAGE_EDITOR_METADATA',
        severity: 'critical',
        category: 'visual_forensics',
        penalty: 45,
        title: {
          ar: `تم تعديل الصورة عبر برنامج تحرير: ${editors}`,
          fr: `Image modifiée par un logiciel d'édition : ${editors}`,
          en: `Image modified with editing software: ${editors}`,
        },
        detail: {
          ar: `لقطات الشاشة الأصلية من الهاتف لا تحتوي على بصمة (${editors}) في بيانات EXIF/XMP/PNG. هذا دليل قاطع على التلاعب بالصورة.`,
          fr: `Une capture d'écran native ne contient jamais la signature (${editors}). Preuve directe de retouche.`,
          en: `Native phone screenshots never contain (${editors}) software metadata chunks.`,
        },
        evidence: {
          editors: imageInspection.matchedEditorSignatures,
          hasPhotoshopIrb: imageInspection.hasPhotoshopIrb,
          tags: imageInspection.softwareTags,
        },
      });
    } else {
      findings.push({
        code: 'IMAGE_METADATA_CLEAN',
        severity: 'pass',
        category: 'visual_forensics',
        penalty: 0,
        title: {
          ar: 'البيانات الوصفية للصورة خالية من بصمات برامج التصميم',
          fr: 'Métadonnées image sans signature de logiciel de retouche',
          en: 'Image metadata has no known photo-editor tags',
        },
        detail: {
          ar: 'لم يتم العثور على وسوم Photoshop أو Canva أو PicsArt داخل ترويسة الصورة (تنبيه: واتساب قد يحذف البيانات الوصفية عند إعادة الضغط).',
          fr: 'Aucune balise Photoshop/Canva/PicsArt détectée (note : WhatsApp supprime souvent les métadonnées).',
          en: 'No Photoshop/Canva/PicsArt tags found in headers (note: messaging apps often strip metadata).',
        },
      });
    }

    // 3.2 Pixel-level ELA & Flat Cover-Up Patch Forensics
    if (imageInspection.flatPatchCount >= 2) {
      findings.push({
        code: 'IMAGE_FLAT_COVER_PATCH',
        severity: 'high',
        category: 'visual_forensics',
        penalty: 28,
        title: {
          ar: `رصد ${imageInspection.flatPatchCount} رقعة(رقع) تغطية مسطحة مشبوهة في البكسلات`,
          fr: `${imageInspection.flatPatchCount} zone(s) de masquage uniforme suspecte(s) détectée(s)`,
          en: `${imageInspection.flatPatchCount} suspicious flat cover-up patch(es) detected`,
        },
        detail: {
          ar: 'تحليل التباين الموضعي كشف مربعات مسطحة ذات حواف حادة غير متسقة مع خلفية لقطة الشاشة (غالباً لمسح المبلغ أو التاريخ الأصلي).',
          fr: 'L’analyse de variance locale a repéré des rectangles uniformes collés sur l’arrière-plan.',
          en: 'Local pixel variance analysis detected pasted flat rectangular patches with sharp boundary discontinuities.',
        },
        evidence: {
          flatPatchCount: imageInspection.flatPatchCount,
        },
      });
    }

    if (imageInspection.heatmap && imageInspection.heatmap.suspiciousCellCount >= 4) {
      const topZ = imageInspection.heatmap.hotspots[0]?.zScore ?? 0;
      const isStrong = topZ >= 5.2 || imageInspection.heatmap.suspiciousCellCount >= 8;
      findings.push({
        code: 'IMAGE_ELA_ANOMALY',
        severity: isStrong ? 'high' : 'medium',
        category: 'visual_forensics',
        penalty: isStrong ? 24 : 12,
        title: {
          ar: `تفاوت موضعي في ضوضاء البكسلات (${imageInspection.heatmap.suspiciousCellCount} منطقة شاذة في الخريطة الحرارية)`,
          fr: `Anomalie de bruit/compression localisée (${imageInspection.heatmap.suspiciousCellCount} zones ELA)`,
          en: `Localized pixel/ELA residual anomaly (${imageInspection.heatmap.suspiciousCellCount} hotspot cells)`,
        },
        detail: {
          ar: `الخريطة الحرارية أظهرت مناطق ذات تباين ضوضاء حاد (أعلى انحراف Z=${topZ})؛ يُرجى فحص المناطق المتوهجة فوق المبلغ والـ RIP والتاريخ.`,
          fr: `Des zones présentent un écart statistique anormal (Z=${topZ}). Vérifiez les zones mises en surbrillance sur le montant et la date.`,
          en: `Localized residual analysis flagged statistical outliers (peak Z=${topZ}). Inspect highlighted hotspots over amount/date/RIP.`,
        },
        evidence: {
          suspiciousCells: imageInspection.heatmap.suspiciousCellCount,
          peakZScore: topZ,
        },
      });
    }

    // Reminder that screenshots are inherently weaker than native PDFs
    if (!input.ocrText) {
      findings.push({
        code: 'SCREENSHOT_LOWER_ASSURANCE',
        severity: 'low',
        category: 'visual_forensics',
        penalty: 6,
        title: {
          ar: 'لقطة الشاشة أقل موثوقية من ملف PDF الأصلي',
          fr: 'Capture d’écran moins fiable qu’un reçu PDF natif',
          en: 'Screenshot provides lower forensic assurance than native PDF',
        },
        detail: {
          ar: 'اطلب دائماً من الزبون تصدير ملف PDF الأصلي مباشرة من تطبيق BaridiMob بدل إرسال لقطة شاشة مضغوطة.',
          fr: 'Demandez toujours au client le reçu PDF exporté directement depuis BaridiMob.',
          en: 'Always ask buyers to share the native PDF receipt exported from BaridiMob instead of a compressed screenshot.',
        },
      });
    }
  }

  // =========================================================================
  // LAYER 2: ALGERIAN RECEIPT PARSING, BANKING MATH & MERCHANT CROSS-CHECK
  // =========================================================================
  const extractedFields = parseAlgerianReceiptText(combinedText);

  // Check for rogue font on the Amount field in PDFs
  if (pdfInspection) {
    const amountFontCheck = detectAmountFontAnomaly(pdfInspection, extractedFields);
    if (amountFontCheck.anomalous) {
      findings.push({
        code: 'PDF_AMOUNT_FONT_ANOMALY',
        severity: 'high',
        category: 'pdf_structure',
        penalty: 24,
        title: {
          ar: `اختلاف نوع الخط في خانة المبلغ (${amountFontCheck.amountFont}) عن بقية الوصل (${amountFontCheck.dominantFont})`,
          fr: `Police différente sur le montant (${amountFontCheck.amountFont}) vs reste du reçu (${amountFontCheck.dominantFont})`,
          en: `Amount field uses a rogue font (${amountFontCheck.amountFont}) differing from receipt body (${amountFontCheck.dominantFont})`,
        },
        detail: {
          ar: 'عند تعديل رقم المبلغ داخل ملف PDF، غالباً لا يملك المزوّر نفس الخط الأصلي المدمج فيقوم المحرر بحقن خط جديد مختلف.',
          fr: 'Lorsqu’un faussaire modifie le montant, l’éditeur injecte une police de substitution différente du document original.',
          en: 'Forging the amount inside a PDF typically injects a fallback font that differs from the original embedded receipt font.',
        },
        evidence: {
          amountFont: amountFontCheck.amountFont ?? '',
          dominantFont: amountFontCheck.dominantFont ?? '',
        },
      });
    }
  }

  // 2.1 Validate every detected 20-digit Algerian RIP / RIB via Mod 97
  const ripResults: RipValidationResult[] = extractedFields.detectedRips.map((rip) =>
    validateRibOrRip(rip)
  );

  for (const r of ripResults) {
    if (!r.valid) {
      findings.push({
        code: 'INVALID_RIP_CHECKSUM',
        severity: 'critical',
        category: 'banking_math',
        penalty: 35,
        title: {
          ar: `رقم RIP/RIB غير صالح رياضياً (${r.normalized})`,
          fr: `RIP/RIB mathématiquement invalide (${r.normalized})`,
          en: `Mathematically invalid Algerian RIP/RIB checksum (${r.normalized})`,
        },
        detail: {
          ar: `مفتاح التحقق (Mod 97) المكتوب هو (${r.providedRipKey}) بينما المفتاح الرياضي الصحيح لهذا الحساب هو (${r.expectedRipKey}). يُحتمل تعديل الرقم يدوياً.`,
          fr: `Clé affichée (${r.providedRipKey}) ≠ clé Modulo 97 attendue (${r.expectedRipKey}). Chiffres probablement altérés.`,
          en: `Displayed check key (${r.providedRipKey}) does not match valid Modulo 97 key (${r.expectedRipKey}).`,
        },
        evidence: {
          rip: r.normalized,
          providedKey: r.providedRipKey,
          expectedKey: r.expectedRipKey,
        },
      });
    } else {
      findings.push({
        code: 'VALID_RIP_CHECKSUM',
        severity: 'pass',
        category: 'banking_math',
        penalty: 0,
        title: {
          ar: `رقم RIP/RIB صحيح رياضياً — ${r.bankName}`,
          fr: `RIP/RIB valide — ${r.bankName}`,
          en: `Valid Algerian RIP/RIB checksum — ${r.bankName}`,
        },
        detail: {
          ar: `تم التحقق من الرقم ${r.normalized} بنجاح عبر خوارزمية Modulo 97${r.isAlgeriePoste ? ` (حساب CCP: ${r.ccpAccount} / مفتاح ${r.ccpKey})` : ''}.`,
          fr: `Numéro ${r.normalized} vérifié via Modulo 97${r.isAlgeriePoste ? ` (CCP ${r.ccpAccount} / clé ${r.ccpKey})` : ''}.`,
          en: `Account ${r.normalized} passed Modulo 97 verification${r.isAlgeriePoste ? ` (CCP ${r.ccpAccount} / key ${r.ccpKey})` : ''}.`,
        },
        evidence: {
          rip: r.normalized,
          bankName: r.bankName,
          ccpAccount: r.ccpAccount,
        },
      });
    }
  }

  // 2.2 Validate BaridiMob P2P Transfer Amount Ceilings & Progressive Fee Brackets
  let feeCheck: BaridiMobFeeValidation | null = null;
  if (
    extractedFields.issuer === 'baridimob' &&
    extractedFields.operationType === 'TRANSFER' &&
    extractedFields.amountDzd !== null
  ) {
    feeCheck = validateBaridiMobTransfer(
      extractedFields.amountDzd,
      extractedFields.feeDzd ?? undefined
    );

    if (!feeCheck.aboveClassicMin) {
      findings.push({
        code: 'BARIDIMOB_AMOUNT_BELOW_MIN',
        severity: 'critical',
        category: 'banking_math',
        penalty: 30,
        title: {
          ar: `المبلغ (${extractedFields.amountDzd} دج) أقل من الحد الأدنى المسموح في بريدي موب`,
          fr: `Montant (${extractedFields.amountDzd} DZD) inférieur au minimum BaridiMob`,
          en: `Amount (${extractedFields.amountDzd} DZD) is below BaridiMob minimum transfer limit`,
        },
        detail: {
          ar: 'تطبيق BaridiMob لا يسمح بإجراء تحويلات أقل من 500 دج (و1000 دج في التحديثات الأخيرة).',
          fr: 'BaridiMob ne permet pas de virements inférieurs au seuil minimum officiel.',
          en: 'BaridiMob rejects transfers below the official minimum threshold (500–1,000 DZD).',
        },
      });
    } else if (!feeCheck.withinDailyLimit) {
      findings.push({
        code: 'BARIDIMOB_EXCEEDS_DAILY_LIMIT',
        severity: 'critical',
        category: 'banking_math',
        penalty: 35,
        title: {
          ar: `المبلغ (${extractedFields.amountDzd.toLocaleString('en-US')} دج) يتجاوز السقف اليومي لبريدي موب (200,000 دج)`,
          fr: `Montant (${extractedFields.amountDzd.toLocaleString('fr-FR')} DZD) supérieur au plafond BaridiMob (200 000 DZD)`,
          en: `Amount (${extractedFields.amountDzd.toLocaleString('en-US')} DZD) exceeds BaridiMob daily ceiling (200,000 DZD)`,
        },
        detail: {
          ar: 'السقف الأقصى لتحويل BaridiMob هو 200,000 دج يومياً؛ ظهور مبلغ أعلى في وصل واحد مؤشر قوي على التزوير.',
          fr: 'Le plafond journalier officiel de virement BaridiMob est de 200 000 DZD.',
          en: 'Official BaridiMob P2P transfer limit is 200,000 DZD/day. A single receipt exceeding this ceiling is highly suspicious.',
        },
      });
    }

    if (extractedFields.feeDzd !== null) {
      if (Math.abs(extractedFields.feeDzd - feeCheck.expectedFeeDzd) >= 0.01) {
        findings.push({
          code: 'BARIDIMOB_FEE_MISMATCH',
          severity: 'critical',
          category: 'banking_math',
          penalty: 35,
          title: {
            ar: `عدم تطابق عمولة بريدي موب! المسجل ${extractedFields.feeDzd} دج والمتوقع ${feeCheck.expectedFeeDzd} دج`,
            fr: `Commission BaridiMob incohérente ! Affichée ${extractedFields.feeDzd} DZD vs attendue ${feeCheck.expectedFeeDzd} DZD`,
            en: `BaridiMob commission mismatch! Shown ${extractedFields.feeDzd} DZD vs expected ${feeCheck.expectedFeeDzd} DZD`,
          },
          detail: {
            ar: `لشريحة المبلغ (${feeCheck.tierLabel})، العمولة الرسمية لبريد الجزائر هي ${feeCheck.expectedFeeDzd} دج. هذه أشهر ثغرة يقع فيها المزوّرون عند تعديل المبلغ ونسيان تعديل العمولة!`,
            fr: `Pour la tranche (${feeCheck.tierLabel}), la commission officielle Algérie Poste est de ${feeCheck.expectedFeeDzd} DZD. Erreur classique lors de la modification du montant.`,
            en: `For transfer tier (${feeCheck.tierLabel}), official Algérie Poste fee is ${feeCheck.expectedFeeDzd} DZD. Forgers routinely edit the principal amount and forget to update the fee.`,
          },
          evidence: {
            amountDzd: extractedFields.amountDzd,
            providedFeeDzd: extractedFields.feeDzd,
            expectedFeeDzd: feeCheck.expectedFeeDzd,
            tier: feeCheck.tierLabel,
          },
        });
      } else {
        findings.push({
          code: 'BARIDIMOB_FEE_VALID',
          severity: 'pass',
          category: 'banking_math',
          penalty: 0,
          title: {
            ar: `عمولة بريدي موب (${extractedFields.feeDzd} دج) متطابقة تماماً مع شريحة المبلغ`,
            fr: `Commission BaridiMob (${extractedFields.feeDzd} DZD) conforme au barème officiel`,
            en: `BaridiMob transfer fee (${extractedFields.feeDzd} DZD) matches official Algérie Poste bracket`,
          },
          detail: {
            ar: `الشريحة (${feeCheck.tierLabel}) تتطلب عمولة ${feeCheck.expectedFeeDzd} دج وهو ما يطابق الوصل.`,
            fr: `La tranche (${feeCheck.tierLabel}) correspond exactement à ${feeCheck.expectedFeeDzd} DZD.`,
            en: `Transfer bracket (${feeCheck.tierLabel}) matches expected fee of ${feeCheck.expectedFeeDzd} DZD.`,
          },
        });
      }
    }
  }

  // 2.3 SATIM Authorization Code check
  if (extractedFields.issuer === 'satim') {
    if (extractedFields.authCode && !/^\d{6}$/.test(extractedFields.authCode)) {
      findings.push({
        code: 'SATIM_AUTH_CODE_FORMAT',
        severity: 'medium',
        category: 'banking_math',
        penalty: 15,
        title: {
          ar: `تنسيق رمز التفويض SATIM غير معتاد (${extractedFields.authCode})`,
          fr: `Format de code d'autorisation SATIM inhabituel (${extractedFields.authCode})`,
          en: `Unusual SATIM authorization code format (${extractedFields.authCode})`,
        },
        detail: {
          ar: 'رمز التفويض البنكي الصادر عن SATIM لبطاقات CIB/الذهبية يتكون عادةً من 6 أرقام.',
          fr: 'Le code d’autorisation bancaire SATIM est généralement composé exactement de 6 chiffres.',
          en: 'SATIM authorization codes for CIB/Edahabia cards are normally exactly 6 digits.',
        },
      });
    } else if (extractedFields.authCode && extractedFields.orderNumber) {
      findings.push({
        code: 'SATIM_FIELDS_COMPLETE',
        severity: 'pass',
        category: 'banking_math',
        penalty: 0,
        title: {
          ar: 'حقول وصل SATIM الأساسية مكتملة (رقم الطلب + رمز التفويض 6 أرقام)',
          fr: 'Champs SATIM complets (N° commande + code d’autorisation 6 chiffres)',
          en: 'Core SATIM CIB/Edahabia fields present (Order # + 6-digit Auth Code)',
        },
        detail: {
          ar: `رقم الطلب: ${extractedFields.orderNumber} | رمز التفويض: ${extractedFields.authCode}.`,
          fr: `Commande : ${extractedFields.orderNumber} | Autorisation : ${extractedFields.authCode}.`,
          en: `Order: ${extractedFields.orderNumber} | Auth Code: ${extractedFields.authCode}.`,
        },
      });
    }
  }

  // 2.4 Timestamp sanity check (future date / far past / PDF CreationDate mismatch)
  if (extractedFields.timestampIso) {
    const txTime = Date.parse(extractedFields.timestampIso);
    const nowMs = now.getTime();
    if (txTime - nowMs > 15 * 60_000) {
      findings.push({
        code: 'TIMESTAMP_IN_FUTURE',
        severity: 'critical',
        category: 'banking_math',
        penalty: 35,
        title: {
          ar: 'تاريخ العملية في الوصل يقع في المستقبل!',
          fr: 'L’horodatage du reçu se situe dans le futur !',
          en: 'Receipt transaction timestamp is in the future!',
        },
        detail: {
          ar: `التاريخ المسجل (${extractedFields.timestampRaw}) متقدم على التوقيت الحالي، وهو مؤشر واضح على تعديل التاريخ.`,
          fr: `Date indiquée (${extractedFields.timestampRaw}) postérieure à l'heure actuelle.`,
          en: `Displayed timestamp (${extractedFields.timestampRaw}) is ahead of the current clock.`,
        },
      });
    }

    if (pdfInspection?.creationDateIso) {
      const pdfCreated = Date.parse(pdfInspection.creationDateIso);
      // A PDF receipt cannot be legitimately created BEFORE the transaction happened!
      if (txTime - pdfCreated > 10 * 60_000) {
        findings.push({
          code: 'PDF_CREATED_BEFORE_TRANSACTION',
          severity: 'critical',
          category: 'metadata',
          penalty: 32,
          title: {
            ar: 'تاريخ إنشاء ملف PDF أقدم من وقت العملية المكتوب داخله!',
            fr: 'Le fichier PDF a été créé AVANT la date de transaction affichée !',
            en: 'PDF CreationDate is earlier than the displayed transaction timestamp!',
          },
          detail: {
            ar: 'يستحيل توليد وصل معاملة قبل حدوثها؛ هذا يعني أن المحتال أخذ وصلاً قديماً وعدّل التاريخ المكتوب داخله.',
            fr: 'Un reçu ne peut pas être généré avant la transaction : un ancien reçu a probablement été falsifié.',
            en: 'A receipt cannot exist before the transaction occurred. This proves an older receipt date was altered.',
          },
          evidence: {
            pdfCreationDate: pdfInspection.creationDateIso,
            receiptTimestamp: extractedFields.timestampIso,
          },
        });
      }
    }
  }

  // 2.5 Merchant Cross-Check (Expected Receiver RIP & Expected Amount)
  if (options.expectedReceiverRip && options.expectedReceiverRip.trim().length > 0) {
    const candidate = extractedFields.receiverRip ?? extractedFields.maskedAccounts[0] ?? null;
    if (candidate) {
      const match = compareMerchantRip(options.expectedReceiverRip, candidate);
      if (!match.matches) {
        findings.push({
          code: 'MERCHANT_RIP_MISMATCH',
          severity: 'critical',
          category: 'merchant_match',
          penalty: 45,
          title: {
            ar: 'رقم RIP المستلم في الوصل لا يطابق حسابك!',
            fr: 'Le RIP destinataire ne correspond PAS à votre compte !',
            en: 'Destination RIP on receipt does NOT match your merchant account!',
          },
          detail: {
            ar: `المتوقع: ${match.normalizedExpected} — الموجود في الوصل: ${candidate}. (تحذير من الاحتيال الثلاثي أو وصل موجه لشخص آخر).`,
            fr: `Attendu : ${match.normalizedExpected} — Trouvé : ${candidate}. Risque d’arnaque triangulaire.`,
            en: `Expected ${match.normalizedExpected}, but receipt shows ${candidate}. High risk of three-way scam or wrong beneficiary.`,
          },
          evidence: {
            expectedRip: match.normalizedExpected,
            foundRip: candidate,
          },
        });
      } else {
        findings.push({
          code: 'MERCHANT_RIP_MATCHED',
          severity: 'pass',
          category: 'merchant_match',
          penalty: 0,
          title: {
            ar: 'رقم RIP المستلم مطابق لحسابك بنجاح',
            fr: 'RIP destinataire confirmé identique à votre compte',
            en: 'Destination RIP matches your merchant account',
          },
          detail: {
            ar:
              match.mode === 'exact'
                ? `تطابق كامل لرقم الـ RIP (${match.normalizedExpected}).`
                : `تطابق الأرقام الأخيرة الظاهرة من الـ RIP المقنّع (${candidate}).`,
            fr:
              match.mode === 'exact'
                ? `Correspondance exacte du RIP (${match.normalizedExpected}).`
                : `Correspondance du suffixe du RIP masqué (${candidate}).`,
            en:
              match.mode === 'exact'
                ? `Exact 20-digit RIP match (${match.normalizedExpected}).`
                : `Masked RIP trailing digits match (${candidate}).`,
          },
        });
      }
    }
  }

  if (options.expectedAmountDzd !== undefined && options.expectedAmountDzd > 0) {
    if (extractedFields.amountDzd !== null) {
      if (Math.abs(extractedFields.amountDzd - options.expectedAmountDzd) > 0.5) {
        findings.push({
          code: 'MERCHANT_AMOUNT_MISMATCH',
          severity: 'high',
          category: 'merchant_match',
          penalty: 30,
          title: {
            ar: `المبلغ في الوصل (${extractedFields.amountDzd} دج) لا يطابق المبلغ المطلوب (${options.expectedAmountDzd} دج)`,
            fr: `Montant du reçu (${extractedFields.amountDzd} DZD) ≠ montant attendu (${options.expectedAmountDzd} DZD)`,
            en: `Receipt amount (${extractedFields.amountDzd} DZD) does not match expected (${options.expectedAmountDzd} DZD)`,
          },
          detail: {
            ar: 'تأكد من عدم وجود نقص في المبلغ المحوّل قبل تأكيد الطلبية.',
            fr: 'Vérifiez la différence de montant avant de valider la commande.',
            en: 'Verify the payment discrepancy before fulfilling the order.',
          },
          evidence: {
            expectedAmountDzd: options.expectedAmountDzd,
            foundAmountDzd: extractedFields.amountDzd,
          },
        });
      } else {
        findings.push({
          code: 'MERCHANT_AMOUNT_MATCHED',
          severity: 'pass',
          category: 'merchant_match',
          penalty: 0,
          title: {
            ar: `المبلغ مطابق تماماً للطلب (${extractedFields.amountDzd} دج)`,
            fr: `Montant conforme à la commande (${extractedFields.amountDzd} DZD)`,
            en: `Receipt amount matches expected order total (${extractedFields.amountDzd} DZD)`,
          },
          detail: {
            ar: 'المبلغ المستخرج من الوصل يطابق القيمة المتوقعة للطلبية.',
            fr: 'Le montant extrait correspond exactement au montant attendu.',
            en: 'Extracted receipt amount matches expected merchant total.',
          },
        });
      }
    }
  }

  // 2.6 Allowlist Profile Check (PDF)
  const allProfiles = [...BUILTIN_RECEIPT_PROFILES, ...(options.customProfiles ?? [])];
  const matchedProfile = selectMatchingProfile(extractedFields, allProfiles);

  if (pdfInspection && matchedProfile) {
    if (pdfInspection.pageCount > matchedProfile.expectedPageCount) {
      findings.push({
        code: 'PROFILE_PAGE_COUNT_MISMATCH',
        severity: 'medium',
        category: 'profile',
        penalty: 12,
        title: {
          ar: `عدد الصفحات (${pdfInspection.pageCount}) يخالف قالب ${matchedProfile.name}`,
          fr: `Nombre de pages (${pdfInspection.pageCount}) non conforme au profil ${matchedProfile.name}`,
          en: `Page count (${pdfInspection.pageCount}) differs from ${matchedProfile.name} profile`,
        },
        detail: {
          ar: `الوصولات الرسمية لهذا النوع تتكون عادة من ${matchedProfile.expectedPageCount} صفحة فقط.`,
          fr: `Les reçus officiels de ce type comportent normalement ${matchedProfile.expectedPageCount} page.`,
          en: `Genuine receipts matching this profile contain ${matchedProfile.expectedPageCount} page.`,
        },
      });
    }
  }

  // =========================================================================
  // LAYER 4: PRIVACY-PRESERVING REPLAY / DUPLICATE DETECTION
  // =========================================================================
  let replay: ReplayCheckResult | null = null;
  if (options.replayStore) {
    replay = await checkAndRecordReplay({
      store: options.replayStore,
      fields: extractedFields,
      fileSha256,
      dHashHex: imageInspection?.dHashHex,
      salt: options.replaySalt,
      label: options.replayLabel,
      recordIfNew: options.recordInReplayStore ?? false,
      now,
    });

    if (replay.isReplay) {
      const seenCount = (replay.previousRecord?.seenCount ?? 1) + 1;
      const firstSeen = replay.previousRecord?.firstSeenIso ?? 'unknown';
      findings.push({
        code: 'RECEIPT_REPLAY_DETECTED',
        severity: 'critical',
        category: 'replay',
        penalty: 50,
        title: {
          ar: `تنبيه حرج: تم استخدام هذا الوصل من قبل! (شوهد ${seenCount} مرات)`,
          fr: `Alerte critique : Reçu déjà utilisé ! (vu ${seenCount} fois)`,
          en: `Critical alert: Receipt replay detected! (seen ${seenCount} times)`,
        },
        detail: {
          ar:
            replay.matchType === 'perceptual_dhash'
              ? `تم رصد تطابق بصري (dHash، مسافة Hamming=${replay.hammingDistance}) مع لقطة شاشة فُحصت سابقاً بتاريخ ${firstSeen}.`
              : `تم رصد تطابق تام لبصمة المعاملة المشفّرة مع وصل فُحص سابقاً بتاريخ ${firstSeen}. قد يكون وصلاً حقيقياً يُعاد استخدامه للاحتيال!`,
          fr:
            replay.matchType === 'perceptual_dhash'
              ? `Correspondance visuelle dHash (distance=${replay.hammingDistance}) avec une capture vue le ${firstSeen}.`
              : `Empreinte de transaction identique à un reçu déjà enregistré le ${firstSeen}.`,
          en:
            replay.matchType === 'perceptual_dhash'
              ? `Visual perceptual hash matched (Hamming distance ${replay.hammingDistance}) a receipt previously seen at ${firstSeen}.`
              : `Cryptographic transaction fingerprint matches a receipt previously seen at ${firstSeen}.`,
        },
        evidence: {
          matchType: replay.matchType,
          firstSeenIso: firstSeen,
          seenCount,
          fingerprintPrefix: replay.fingerprintHash.slice(0, 16),
        },
      });
    } else {
      findings.push({
        code: 'RECEIPT_NOT_REPLAYED',
        severity: 'pass',
        category: 'replay',
        penalty: 0,
        title: {
          ar: 'الوصل غير مكرر في السجل المحلي',
          fr: 'Aucune réutilisation détectée dans le registre local',
          en: 'No replay found in local hashed ledger',
        },
        detail: {
          ar: `بصمة التحقق المشفرة (${replay.fingerprintHash.slice(0, 12)}…) لم يسبق تسجيلها.`,
          fr: `Empreinte salée (${replay.fingerprintHash.slice(0, 12)}…) jamais enregistrée auparavant.`,
          en: `Salted fingerprint (${replay.fingerprintHash.slice(0, 12)}…) has not been seen before.`,
        },
      });
    }
  }

  // Informational tag if synthetic specimen watermark is present
  if (extractedFields.containsSyntheticWatermark) {
    findings.push({
      code: 'SYNTHETIC_SPECIMEN_WATERMARK',
      severity: 'info',
      category: 'profile',
      penalty: 0,
      title: {
        ar: 'نموذج اختبار اصطناعي (Demo Specimen)',
        fr: 'Spécimen de test synthétique (Démo)',
        en: 'Synthetic Test Specimen (Demo Mode)',
      },
      detail: {
        ar: 'هذا الملف يحمل علامة «نموذج اختبار اصطناعي» المخصّص لتجربة محرك الفحص الجنائي.',
        fr: 'Ce fichier porte le filigrane de spécimen synthétique destiné aux tests forensiques.',
        en: 'This file carries a synthetic test watermark intended solely for forensic engine testing.',
      },
    });
  }

  // Compute deterministic Trust Score (0..100)
  const totalPenalty = findings.reduce((sum, f) => sum + f.penalty, 0);
  const trustScore = Math.max(0, Math.min(100, 100 - totalPenalty));
  const verdict = classifyVerdict(trustScore, findings);

  // Order findings by severity (critical -> high -> medium -> low -> info -> pass)
  const severityOrder: Record<ForensicFinding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
    pass: 5,
  };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    engineVersion: ENGINE_VERSION,
    analyzedAtIso: now.toISOString(),
    fileType,
    fileName,
    fileSha256,
    trustScore,
    verdict,
    summary: buildSummary(verdict, trustScore),
    safetyNotice: SAFETY_NOTICE,
    matchedProfileId: matchedProfile?.id ?? null,
    extractedFields,
    findings,
    pdfInspection,
    imageInspection,
    replay,
    bankingChecks: {
      rips: ripResults,
      feeCheck,
    },
  };
}
