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
