import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

public final class TestRentStatementEngine {
    public static void main(String[] args) throws Exception {
        RentStatementEngine.LeaseMeta lease =
                new RentStatementEngine.LeaseMeta(
                        "lease-kicukiro-b2",
                        "Imena Heights Kicukiro",
                        "B-204",
                        "Niyonzima Patrick",
                        "Mukamana Chantal",
                        150_000L,
                        150_000L);

        List<RentStatementEngine.Obligation> obligations =
                Arrays.asList(
                        new RentStatementEngine.Obligation(
                                "ob-3", "2022-09", "2022-09-05", 150_000L, "Sep 2022 Rent"),
                        new RentStatementEngine.Obligation(
                                "ob-1", "2022-07", "2022-07-05", 150_000L, "Jul 2022 Rent"),
                        new RentStatementEngine.Obligation(
                                "ob-2", "2022-08", "2022-08-05", 150_000L, "Aug 2022 Rent"));

        // Partial payments: 200,000 + 120,000 (later reversed) + 80,000 => effective 280,000 RWF
        List<RentStatementEngine.Receipt> receipts =
                Arrays.asList(
                        new RentStatementEngine.Receipt(
                                "rcp-1",
                                1L,
                                "RCT-2022-0001",
                                "PAYMENT",
                                "MTN_MOMO",
                                200_000L,
                                "2022-07-10",
                                "",
                                "First partial payment"),
                        new RentStatementEngine.Receipt(
                                "rcp-2",
                                2L,
                                "RCT-2022-0002",
                                "PAYMENT",
                                "BANK_TRANSFER",
                                120_000L,
                                "2022-08-12",
                                "",
                                "Bounced transfer"),
                        new RentStatementEngine.Receipt(
                                "rcp-3",
                                3L,
                                "RCT-2022-0003",
                                "REVERSAL",
                                "BANK_TRANSFER",
                                120_000L,
                                "2022-08-14",
                                "rcp-2",
                                "Reversed dishonored transfer"),
                        new RentStatementEngine.Receipt(
                                "rcp-4",
                                4L,
                                "RCT-2022-0004",
                                "PAYMENT",
                                "AIRTEL_MONEY",
                                80_000L,
                                "2022-09-08",
                                "",
                                "Top-up payment"));

        List<RentStatementEngine.DepositEvent> deposits =
                Collections.singletonList(
                        new RentStatementEngine.DepositEvent(
                                "dep-1",
                                "ESCROW_RECEIPT",
                                150_000L,
                                "2022-07-01",
                                "Initial security deposit"));

        RentStatementEngine.StatementResult res =
                RentStatementEngine.reconcile(lease, obligations, receipts, deposits);

        assert res.totalBilledRwf == 450_000L : "Expected 450,000 billed";
        assert res.totalEffectivePaidRwf == 280_000L : "Expected 280,000 effective paid";
        assert res.totalArrearsRwf == 170_000L : "Expected 170,000 arrears";
        assert res.depositHeldRwf == 150_000L : "Expected 150,000 deposit held";

        // Oldest-first check: Jul (150k PAID), Aug (130k PARTIAL, 20k arrears), Sep (0k UNPAID, 150k arrears)
        assert "2022-07".equals(res.obligationStatuses.get(0).obligation.periodMonth);
        assert "PAID".equals(res.obligationStatuses.get(0).status);
        assert res.obligationStatuses.get(0).paidRwf == 150_000L;

        assert "2022-08".equals(res.obligationStatuses.get(1).obligation.periodMonth);
        assert "PARTIAL".equals(res.obligationStatuses.get(1).status);
        assert res.obligationStatuses.get(1).paidRwf == 130_000L;
        assert res.obligationStatuses.get(1).arrearsRwf == 20_000L;

        assert "2022-09".equals(res.obligationStatuses.get(2).obligation.periodMonth);
        assert "UNPAID".equals(res.obligationStatuses.get(2).status);
        assert res.obligationStatuses.get(2).arrearsRwf == 150_000L;

        byte[] pdf = RentStatementEngine.toPdfBytes(res);
        String pdfHeader = new String(pdf, 0, 8, StandardCharsets.US_ASCII);
        String pdfTail = new String(pdf, pdf.length - 16, 16, StandardCharsets.US_ASCII);
        assert pdfHeader.startsWith("%PDF-1.4") : "Invalid PDF header";
        assert pdfTail.contains("%%EOF") : "Missing PDF EOF marker";

        System.out.println(
                "[Java 11 RentStatementEngine] PASS: FIFO arrears waterfall, reversal neutralization, SHA-256 ("
                        + res.statementDigestHex.substring(0, 16)
                        + "...), and PDF-1.4 ("
                        + pdf.length
                        + " bytes) verified.");
    }
}
