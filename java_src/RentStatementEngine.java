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

