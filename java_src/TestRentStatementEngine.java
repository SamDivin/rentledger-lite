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
