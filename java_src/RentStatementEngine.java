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
