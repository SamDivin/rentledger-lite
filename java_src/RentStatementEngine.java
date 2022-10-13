import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * RentLedger Lite — Deterministic Java 11 Oldest-First FIFO Arrears Allocator
 * & Raw PDF-1.4 Binary Statement Generator.
 *
 * Guarantees:
 * 1. Exact 64-bit integer arithmetic (RWF minor units; IEEE-754 floats forbidden).
 * 2. Oldest-unpaid obligation first (FIFO) waterfall allocation of partial payments.
 * 3. Append-only reversal awareness: reversed receipts remain visible in history
 *    while zeroing their net allocation without mutating historical records.
 * 4. Canonical SHA-256 statement digest identical across TENANT and LANDLORD views.
 */
public final class RentStatementEngine {

    public static final class LeaseMeta {
        public final String leaseId;
        public final String propertyName;
        public final String unitCode;
        public final String tenantName;
        public final String landlordName;
        public final long monthlyRentRwf;
        public final long depositRequiredRwf;

        public LeaseMeta(
                String leaseId,
                String propertyName,
                String unitCode,
                String tenantName,
                String landlordName,
                long monthlyRentRwf,
                long depositRequiredRwf) {
            this.leaseId = leaseId;
            this.propertyName = propertyName;
            this.unitCode = unitCode;
            this.tenantName = tenantName;
            this.landlordName = landlordName;
            this.monthlyRentRwf = monthlyRentRwf;
            this.depositRequiredRwf = depositRequiredRwf;
        }
    }

    public static final class Obligation {
        public final String obligationId;
        public final String periodMonth;
        public final String dueDate;
        public final long amountDueRwf;
        public final String description;

        public Obligation(
                String obligationId,
                String periodMonth,
                String dueDate,
                long amountDueRwf,
                String description) {
            if (amountDueRwf <= 0) {
                throw new IllegalArgumentException("Obligation amount must be > 0");
            }
            this.obligationId = obligationId;
            this.periodMonth = periodMonth;
            this.dueDate = dueDate;
            this.amountDueRwf = amountDueRwf;
            this.description = description;
        }
    }

    public static final class Receipt {
        public final String receiptId;
        public final long seqNo;
        public final String receiptRef;
        public final String entryKind; // PAYMENT or REVERSAL
        public final String channel;
        public final long amountRwf;
        public final String paidAt;
        public final String reversesReceiptId;
        public final String memo;

        public Receipt(
                String receiptId,
                long seqNo,
                String receiptRef,
                String entryKind,
                String channel,
                long amountRwf,
                String paidAt,
                String reversesReceiptId,
                String memo) {
            if (amountRwf <= 0) {
                throw new IllegalArgumentException("Receipt amount must be > 0");
            }
            this.receiptId = receiptId;
            this.seqNo = seqNo;
            this.receiptRef = receiptRef;
            this.entryKind = entryKind;
            this.channel = channel;
            this.amountRwf = amountRwf;
            this.paidAt = paidAt;
            this.reversesReceiptId = reversesReceiptId == null ? "" : reversesReceiptId;
            this.memo = memo;
        }
    }

    public static final class DepositEvent {
        public final String depositEventId;
        public final String eventKind; // ESCROW_RECEIPT | REFUND_RELEASE | REVERSAL
        public final long amountRwf;
        public final String recordedAt;
        public final String note;

        public DepositEvent(
                String depositEventId,
                String eventKind,
                long amountRwf,
                String recordedAt,
                String note) {
            this.depositEventId = depositEventId;
            this.eventKind = eventKind;
            this.amountRwf = amountRwf;
            this.recordedAt = recordedAt;
            this.note = note;
        }
    }

    public static final class AllocationSlice {
        public final String receiptId;
        public final String receiptRef;
        public final String obligationId;
        public final String periodMonth;
        public final long allocatedRwf;

        public AllocationSlice(
                String receiptId,
                String receiptRef,
                String obligationId,
                String periodMonth,
                long allocatedRwf) {
            this.receiptId = receiptId;
            this.receiptRef = receiptRef;
            this.obligationId = obligationId;
            this.periodMonth = periodMonth;
            this.allocatedRwf = allocatedRwf;
        }
    }

    public static final class ObligationStatus {
        public final Obligation obligation;
        public final long paidRwf;
        public final long arrearsRwf;
        public final String status; // PAID | PARTIAL | UNPAID
        public final List<AllocationSlice> allocations;

        public ObligationStatus(
                Obligation obligation,
                long paidRwf,
                long arrearsRwf,
                String status,
                List<AllocationSlice> allocations) {
            this.obligation = obligation;
            this.paidRwf = paidRwf;
            this.arrearsRwf = arrearsRwf;
            this.status = status;
            this.allocations = allocations;
        }
    }

    public static final class RunningLedgerLine {
        public final String lineType; // OBLIGATION | PAYMENT | REVERSAL
        public final String dateIso;
        public final String reference;
        public final String description;
        public final long debitObligationRwf;
        public final long creditPaymentRwf;
        public final long runningBalanceRwf;

        public RunningLedgerLine(
                String lineType,
                String dateIso,
                String reference,
                String description,
                long debitObligationRwf,
                long creditPaymentRwf,
                long runningBalanceRwf) {
            this.lineType = lineType;
            this.dateIso = dateIso;
            this.reference = reference;
            this.description = description;
            this.debitObligationRwf = debitObligationRwf;
            this.creditPaymentRwf = creditPaymentRwf;
            this.runningBalanceRwf = runningBalanceRwf;
        }
    }

    public static final class StatementResult {
        public final LeaseMeta lease;
        public final long totalBilledRwf;
        public final long totalEffectivePaidRwf;
        public final long totalArrearsRwf;
        public final long unappliedCreditRwf;
        public final long netBalanceRwf; // positive = tenant owes arrears, negative = tenant credit
        public final long depositHeldRwf;
        public final long depositShortfallRwf;
        public final String statementDigestHex;
        public final List<ObligationStatus> obligationStatuses;
        public final List<AllocationSlice> waterfallSlices;
        public final List<RunningLedgerLine> chronologicalLines;

        public StatementResult(
                LeaseMeta lease,
                long totalBilledRwf,
                long totalEffectivePaidRwf,
                long totalArrearsRwf,
                long unappliedCreditRwf,
                long netBalanceRwf,
                long depositHeldRwf,
                long depositShortfallRwf,
                String statementDigestHex,
                List<ObligationStatus> obligationStatuses,
                List<AllocationSlice> waterfallSlices,
                List<RunningLedgerLine> chronologicalLines) {
            this.lease = lease;
            this.totalBilledRwf = totalBilledRwf;
            this.totalEffectivePaidRwf = totalEffectivePaidRwf;
            this.totalArrearsRwf = totalArrearsRwf;
            this.unappliedCreditRwf = unappliedCreditRwf;
            this.netBalanceRwf = netBalanceRwf;
            this.depositHeldRwf = depositHeldRwf;
            this.depositShortfallRwf = depositShortfallRwf;
            this.statementDigestHex = statementDigestHex;
            this.obligationStatuses = obligationStatuses;
            this.waterfallSlices = waterfallSlices;
            this.chronologicalLines = chronologicalLines;
        }
    }

    public static StatementResult reconcile(
            LeaseMeta lease,
            List<Obligation> rawObligations,
            List<Receipt> rawReceipts,
            List<DepositEvent> depositEvents) {

        List<Obligation> obligations = new ArrayList<>(rawObligations);
        obligations.sort(
                Comparator.comparing((Obligation o) -> o.dueDate)
                        .thenComparing(o -> o.periodMonth)
                        .thenComparing(o -> o.obligationId));

        List<Receipt> receipts = new ArrayList<>(rawReceipts);
        receipts.sort(Comparator.comparingLong((Receipt r) -> r.seqNo));

        Set<String> reversedPaymentIds = new HashSet<>();
        for (Receipt r : receipts) {
            if ("REVERSAL".equals(r.entryKind) && !r.reversesReceiptId.isEmpty()) {
                reversedPaymentIds.add(r.reversesReceiptId);
            }
        }

        int n = obligations.size();
        long[] paidPerObligation = new long[n];
        List<List<AllocationSlice>> perObligationSlices = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            perObligationSlices.add(new ArrayList<>());
        }

        List<AllocationSlice> allSlices = new ArrayList<>();
        long unappliedCredit = 0L;
        long totalEffectivePaid = 0L;

        // Deterministic Oldest-First FIFO Waterfall Allocation
        for (Receipt r : receipts) {
            if (!"PAYMENT".equals(r.entryKind)) {
                continue;
            }
            if (reversedPaymentIds.contains(r.receiptId)) {
                continue;
            }
            totalEffectivePaid = Math.addExact(totalEffectivePaid, r.amountRwf);
            long remaining = r.amountRwf;

            for (int i = 0; i < n && remaining > 0L; i++) {
                Obligation ob = obligations.get(i);
                long unpaid = ob.amountDueRwf - paidPerObligation[i];
                if (unpaid <= 0L) {
                    continue;
                }
                long alloc = Math.min(remaining, unpaid);
                paidPerObligation[i] = Math.addExact(paidPerObligation[i], alloc);
                remaining -= alloc;

                AllocationSlice slice =
                        new AllocationSlice(
                                r.receiptId, r.receiptRef, ob.obligationId, ob.periodMonth, alloc);
                perObligationSlices.get(i).add(slice);
                allSlices.add(slice);
            }

            if (remaining > 0L) {
                unappliedCredit = Math.addExact(unappliedCredit, remaining);
            }
        }

        long totalBilled = 0L;
        long totalArrears = 0L;
        List<ObligationStatus> statuses = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            Obligation ob = obligations.get(i);
            totalBilled = Math.addExact(totalBilled, ob.amountDueRwf);
            long paid = paidPerObligation[i];
            long arrears = ob.amountDueRwf - paid;
            totalArrears = Math.addExact(totalArrears, arrears);
            String st = paid == 0L ? "UNPAID" : (arrears == 0L ? "PAID" : "PARTIAL");
            statuses.add(new ObligationStatus(ob, paid, arrears, st, perObligationSlices.get(i)));
        }

        // Chronological Running Statement (identical for Tenant and Landlord)
        List<RunningLedgerLine> rawEvents = new ArrayList<>();
        for (Obligation ob : obligations) {
            rawEvents.add(
                    new RunningLedgerLine(
                            "OBLIGATION",
                            ob.dueDate,
                            ob.periodMonth,
                            ob.description,
                            ob.amountDueRwf,
                            0L,
                            0L));
        }
        for (Receipt r : receipts) {
            if ("PAYMENT".equals(r.entryKind)) {
                rawEvents.add(
                        new RunningLedgerLine(
                                "PAYMENT",
                                r.paidAt.length() >= 10 ? r.paidAt.substring(0, 10) : r.paidAt,
                                r.receiptRef,
                                r.channel + " · " + r.memo,
                                0L,
                                r.amountRwf,
                                0L));
            } else {
                rawEvents.add(
                        new RunningLedgerLine(
                                "REVERSAL",
                                r.paidAt.length() >= 10 ? r.paidAt.substring(0, 10) : r.paidAt,
                                r.receiptRef,
                                "REVERSAL (" + r.reversesReceiptId + ") · " + r.memo,
                                r.amountRwf,
                                0L,
                                0L));
            }
        }
        rawEvents.sort(
                Comparator.comparing((RunningLedgerLine l) -> l.dateIso)
                        .thenComparingInt(
                                l ->
                                        "OBLIGATION".equals(l.lineType)
                                                ? 0
                                                : ("PAYMENT".equals(l.lineType) ? 1 : 2)));

        List<RunningLedgerLine> chronological = new ArrayList<>(rawEvents.size());
        long running = 0L;
        for (RunningLedgerLine ev : rawEvents) {
            running = Math.addExact(running, ev.debitObligationRwf - ev.creditPaymentRwf);
            chronological.add(
                    new RunningLedgerLine(
                            ev.lineType,
                            ev.dateIso,
                            ev.reference,
                            ev.description,
                            ev.debitObligationRwf,
                            ev.creditPaymentRwf,
                            running));
        }

        long depositHeld = 0L;
        for (DepositEvent d : depositEvents) {
            if ("ESCROW_RECEIPT".equals(d.eventKind)) {
                depositHeld = Math.addExact(depositHeld, d.amountRwf);
            } else {
                depositHeld -= d.amountRwf;
            }
        }
        long depositShortfall = Math.max(0L, lease.depositRequiredRwf - depositHeld);
        long netBalance = totalBilled - totalEffectivePaid;

        // Canonical SHA-256 Digest proving Landlord & Tenant view identical state
        StringBuilder canonical = new StringBuilder();
        canonical
                .append(lease.leaseId)
                .append('|')
                .append(totalBilled)
                .append('|')
                .append(totalEffectivePaid)
                .append('|')
                .append(totalArrears)
                .append('|')
                .append(unappliedCredit)
                .append('|')
                .append(depositHeld);
        for (ObligationStatus os : statuses) {
            canonical
                    .append("|OB:")
                    .append(os.obligation.periodMonth)
                    .append(':')
                    .append(os.paidRwf)
                    .append(':')
                    .append(os.arrearsRwf);
        }
        for (AllocationSlice sl : allSlices) {
            canonical
                    .append("|SL:")
                    .append(sl.receiptRef)
                    .append("->")
                    .append(sl.periodMonth)
                    .append(':')
                    .append(sl.allocatedRwf);
        }

        String digestHex = sha256Hex(canonical.toString());
        return new StatementResult(
                lease,
                totalBilled,
                totalEffectivePaid,
                totalArrears,
                unappliedCredit,
                netBalance,
                depositHeld,
                depositShortfall,
                digestHex,
                statuses,
                allSlices,
                chronological);
    }

    public static String sha256Hex(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] bytes = md.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) {
                sb.append(String.format("%02x", b & 0xff));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static String escJson(String s) {
        StringBuilder sb = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    sb.append("\\\"");
                    break;
                case '\\':
                    sb.append("\\\\");
                    break;
                case '\n':
                    sb.append("\\n");
                    break;
                case '\r':
                    sb.append("\\r");
                    break;
                case '\t':
                    sb.append("\\t");
                    break;
                default:
                    sb.append(c);
            }
        }
        return sb.toString();
    }

    public static String toJson(StatementResult res) {
        StringBuilder sb = new StringBuilder(2048);
        sb.append('{');
        sb.append("\"engine\":\"OpenJDK-11-FIFO-Waterfall\",");
        sb.append("\"leaseId\":\"").append(escJson(res.lease.leaseId)).append("\",");
        sb.append("\"totalBilledRwf\":").append(res.totalBilledRwf).append(',');
        sb.append("\"totalEffectivePaidRwf\":").append(res.totalEffectivePaidRwf).append(',');
        sb.append("\"totalArrearsRwf\":").append(res.totalArrearsRwf).append(',');
        sb.append("\"unappliedCreditRwf\":").append(res.unappliedCreditRwf).append(',');
        sb.append("\"netBalanceRwf\":").append(res.netBalanceRwf).append(',');
        sb.append("\"depositHeldRwf\":").append(res.depositHeldRwf).append(',');
        sb.append("\"depositShortfallRwf\":").append(res.depositShortfallRwf).append(',');
        sb.append("\"statementDigestHex\":\"").append(res.statementDigestHex).append("\",");

        sb.append("\"obligations\":[");
        for (int i = 0; i < res.obligationStatuses.size(); i++) {
            if (i > 0) sb.append(',');
            ObligationStatus os = res.obligationStatuses.get(i);
            sb.append('{');
            sb.append("\"obligationId\":\"")
                    .append(escJson(os.obligation.obligationId))
                    .append("\",");
            sb.append("\"periodMonth\":\"")
                    .append(escJson(os.obligation.periodMonth))
                    .append("\",");
            sb.append("\"dueDate\":\"").append(escJson(os.obligation.dueDate)).append("\",");
            sb.append("\"description\":\"")
                    .append(escJson(os.obligation.description))
                    .append("\",");
            sb.append("\"amountDueRwf\":").append(os.obligation.amountDueRwf).append(',');
            sb.append("\"paidRwf\":").append(os.paidRwf).append(',');
            sb.append("\"arrearsRwf\":").append(os.arrearsRwf).append(',');
            sb.append("\"status\":\"").append(os.status).append("\",");
            sb.append("\"allocations\":[");
            for (int j = 0; j < os.allocations.size(); j++) {
                if (j > 0) sb.append(',');
                AllocationSlice sl = os.allocations.get(j);
                sb.append('{');
                sb.append("\"receiptId\":\"").append(escJson(sl.receiptId)).append("\",");
                sb.append("\"receiptRef\":\"").append(escJson(sl.receiptRef)).append("\",");
                sb.append("\"allocatedRwf\":").append(sl.allocatedRwf);
                sb.append('}');
            }
            sb.append("]}");
        }
        sb.append("],");

        sb.append("\"chronologicalLines\":[");
        for (int i = 0; i < res.chronologicalLines.size(); i++) {
            if (i > 0) sb.append(',');
            RunningLedgerLine ln = res.chronologicalLines.get(i);
            sb.append('{');
            sb.append("\"lineType\":\"").append(ln.lineType).append("\",");
            sb.append("\"dateIso\":\"").append(escJson(ln.dateIso)).append("\",");
            sb.append("\"reference\":\"").append(escJson(ln.reference)).append("\",");
            sb.append("\"description\":\"").append(escJson(ln.description)).append("\",");
            sb.append("\"debitObligationRwf\":").append(ln.debitObligationRwf).append(',');
            sb.append("\"creditPaymentRwf\":").append(ln.creditPaymentRwf).append(',');
            sb.append("\"runningBalanceRwf\":").append(ln.runningBalanceRwf);
            sb.append('}');
        }
        sb.append("]}");
        return sb.toString();
    }

    private static String pdfSafe(String text) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '(' || c == ')' || c == '\\') {
                sb.append('\\').append(c);
            } else if (c >= 32 && c <= 126) {
                sb.append(c);
            } else {
                sb.append('-');
            }
        }
        return sb.toString();
    }

    /**
     * Generates a valid standalone PDF-1.4 document with exact xref byte offsets.
     */
    public static byte[] toPdfBytes(StatementResult res) throws IOException {
        List<String> lines = new ArrayList<>();
        lines.add("RENTLEDGER LITE - CERTIFIED TENANCY & ARREARS STATEMENT");
        lines.add("==================================================================");
        lines.add(
                "Property: "
                        + res.lease.propertyName
                        + "   Unit: "
                        + res.lease.unitCode
                        + "   Lease: "
                        + res.lease.leaseId);
        lines.add(
                "Landlord: "
                        + res.lease.landlordName
                        + "   Tenant: "
                        + res.lease.tenantName);
        lines.add("------------------------------------------------------------------");
        lines.add(
                String.format(
                        "Total Billed: %,d RWF | Effective Paid: %,d RWF | Net Arrears: %,d RWF",
                        res.totalBilledRwf, res.totalEffectivePaidRwf, res.totalArrearsRwf));
        lines.add(
                String.format(
                        "Security Deposit Held: %,d / %,d RWF | Unapplied Credit: %,d RWF",
                        res.depositHeldRwf, res.lease.depositRequiredRwf, res.unappliedCreditRwf));
        lines.add("SHA-256 Digest: " + res.statementDigestHex);
        lines.add("------------------------------------------------------------------");
        lines.add("OLDEST-FIRST FIFO OBLIGATION WATERFALL:");
        for (ObligationStatus os : res.obligationStatuses) {
            lines.add(
                    String.format(
                            "  %s (Due %s)  Due: %,9d  Paid: %,9d  Arrears: %,9d  [%s]",
                            os.obligation.periodMonth,
                            os.obligation.dueDate,
                            os.obligation.amountDueRwf,
                            os.paidRwf,
                            os.arrearsRwf,
                            os.status));
        }
        lines.add("------------------------------------------------------------------");
        lines.add("CHRONOLOGICAL LEDGER LINES:");
        int maxLines = Math.min(res.chronologicalLines.size(), 18);
        for (int i = 0; i < maxLines; i++) {
            RunningLedgerLine ln = res.chronologicalLines.get(i);
            lines.add(
                    String.format(
                            "  %s  %-10s  %-14s  +%,8d  -%,8d  Bal: %,9d",
                            ln.dateIso,
                            ln.lineType,
                            ln.reference,
                            ln.debitObligationRwf,
                            ln.creditPaymentRwf,
                            ln.runningBalanceRwf));
        }

        StringBuilder stream = new StringBuilder();
        stream.append("BT\n/F1 9 Tf\n36 756 Td\n14 TL\n");
        for (String line : lines) {
            stream.append('(').append(pdfSafe(line)).append(") Tj T*\n");
        }
        stream.append("ET\n");
        byte[] streamBytes = stream.toString().getBytes(StandardCharsets.US_ASCII);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Integer> offsets = new ArrayList<>();
        writeAscii(out, "%PDF-1.4\n");

        offsets.add(out.size());
        writeAscii(out, "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(out, "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(
                out,
                "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(
                out,
                "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(out, "5 0 obj\n<< /Length " + streamBytes.length + " >>\nstream\n");
        out.write(streamBytes);
        writeAscii(out, "endstream\nendobj\n");

        int xrefOffset = out.size();
        writeAscii(out, "xref\n0 6\n0000000000 65535 f \n");
        for (int off : offsets) {
            writeAscii(out, String.format("%010d 00000 n \n", off));
        }
        writeAscii(
                out,
                "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF\n");
        return out.toByteArray();
    }

    private static void writeAscii(ByteArrayOutputStream out, String s) throws IOException {
        out.write(s.getBytes(StandardCharsets.US_ASCII));
    }

    public static void main(String[] args) throws Exception {
        boolean pdfMode = args.length > 0 && "--pdf".equals(args[0]);
        BufferedReader br =
                new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));

        LeaseMeta lease =
                new LeaseMeta("unknown", "Property", "U1", "Tenant", "Landlord", 100000L, 100000L);
        List<Obligation> obligations = new ArrayList<>();
        List<Receipt> receipts = new ArrayList<>();
        List<DepositEvent> deposits = new ArrayList<>();

        String line;
        while ((line = br.readLine()) != null) {
            if (line.isBlank()) continue;
            String[] parts = line.split("\t", -1);
            String tag = parts[0];
            if ("LEASE".equals(tag) && parts.length >= 8) {
                lease =
                        new LeaseMeta(
                                parts[1],
                                parts[2],
                                parts[3],
                                parts[4],
                                parts[5],
                                Long.parseLong(parts[6]),
                                Long.parseLong(parts[7]));
            } else if ("OBLIGATION".equals(tag) && parts.length >= 6) {
                obligations.add(
                        new Obligation(
                                parts[1],
                                parts[2],
                                parts[3],
                                Long.parseLong(parts[4]),
                                parts[5]));
            } else if ("RECEIPT".equals(tag) && parts.length >= 10) {
                receipts.add(
                        new Receipt(
                                parts[1],
                                Long.parseLong(parts[2]),
                                parts[3],
                                parts[4],
                                parts[5],
                                Long.parseLong(parts[6]),
                                parts[7],
                                parts[8],
                                parts[9]));
            } else if ("DEPOSIT".equals(tag) && parts.length >= 6) {
                deposits.add(
                        new DepositEvent(
                                parts[1],
                                parts[2],
                                Long.parseLong(parts[3]),
                                parts[4],
                                parts[5]));
            }
        }

        StatementResult result = reconcile(lease, obligations, receipts, deposits);
        if (pdfMode) {
            System.out.write(toPdfBytes(result));
            System.out.flush();
        } else {
            System.out.println(toJson(result));
        }
    }
}
