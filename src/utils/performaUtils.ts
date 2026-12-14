/**
 * Extract the leading numeric value from strings like "10 Pkts", "100 pcs", "1 Box", or "250".
 */
export const parseNumericFromText = (raw?: string | number | null): number => {
  if (raw === undefined || raw === null) return 0;
  const match = String(raw).trim().match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
};

/**
 * Shared line-item formula for Particular and Performa:
 *   Total Amount = Per Piece Rate * Pieces per Case * Number of Cases
 *
 * Where:
 *   - Per Piece Rate  = Rate / numeric(Rate Per), or Rate when Rate Per has no numeric quantity
 *   - Pieces per Case = numeric(Case Contents), falling back to pktPerUnit (default 1)
 *   - Number of Cases = Cases (requiredCases)
 */
export const calculatePerformaLineAmount = (
  rateVal: string | number | undefined,
  ratePerVal: string | undefined,
  caseContentsVal: string | undefined,
  casesVal: string | number | undefined,
  fallbackPktUnit?: string | number
): string => {
  const rawRate = parseFloat(String(rateVal ?? '')) || 0;
  const ratePerQty = parseNumericFromText(ratePerVal);
  const perPieceRate = ratePerQty > 0 ? rawRate / ratePerQty : rawRate;

  const caseContentsQty = parseNumericFromText(caseContentsVal);
  const fallbackPieces = parseFloat(String(fallbackPktUnit ?? '')) || 1;
  const piecesPerCase = caseContentsQty > 0 ? caseContentsQty : (fallbackPieces > 0 ? fallbackPieces : 1);

  const numberOfCases = parseFloat(String(casesVal ?? '')) || 0;
  return (perPieceRate * piecesPerCase * numberOfCases).toFixed(2);
};
