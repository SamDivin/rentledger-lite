JAVAC ?= javac
JAVA ?= java
OUT_DIR := ../java_bin

.PHONY: all test clean

all: $(OUT_DIR)/RentStatementEngine.class $(OUT_DIR)/TestRentStatementEngine.class

$(OUT_DIR)/RentStatementEngine.class $(OUT_DIR)/TestRentStatementEngine.class: RentStatementEngine.java TestRentStatementEngine.java
	mkdir -p $(OUT_DIR)
	$(JAVAC) -encoding UTF-8 -Xlint:all -Werror -d $(OUT_DIR) RentStatementEngine.java TestRentStatementEngine.java

