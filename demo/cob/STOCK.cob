       IDENTIFICATION DIVISION.
       PROGRAM-ID. STOCK.
      *----------------------------------------------------------------
      * The stockroom: every carton on every shelf is a row of CAST,
      * and this program writes them all, on the CPU. Which item is in
      * a carton and how many of them is worked out from its number,
      * so the stock is the same each night.
      *
      * With WANTED, an item's number, its cartons stay as they are
      * and all the others turn clear, by HOW-CLEAR. The carton that
      * is CHOSEN, a row from 1, slides out by OUT-BY and turns clear
      * by it too, and the one under the pointer, HOT, lights up.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 N                        PIC S9(9) COMP-5.
       01 R                        PIC S9(9) COMP-5.
       01 K                        PIC S9(9) COMP-5.
       01 RACK                     PIC S9(9) COMP-5.
       01 SIDE-NO                  PIC S9(4) COMP-5.
       01 LEVEL-NO                 PIC S9(9) COMP-5.
       01 BAY                      PIC S9(9) COMP-5.
       01 ITEM-NO                  PIC S9(9) COMP-5.
       01 QUANTITY                 PIC S9(9) COMP-5.
       01 LUCK                     PIC S9(9) COMP-5.
       01 WIDE                     COMP-2.
       01 HIGH                     COMP-2.
       01 DEEP                     COMP-2.
       01 LOOKS                    COMP-2.
       01 CLEAR-BY                 COMP-2.
       LINKAGE SECTION.
       COPY CAST.
       01 STOCKROOM.
          05 ACTOR-TOTAL           PIC S9(9) COMP-5.
          05 RACKS                 PIC S9(9) COMP-5.
          05 LEVELS                PIC S9(9) COMP-5.
          05 BAYS                  PIC S9(9) COMP-5.
          05 RACK-APART            COMP-2.
          05 LEVEL-APART           COMP-2.
          05 WANTED                PIC S9(9) COMP-5.
          05 HOW-CLEAR             COMP-2.
          05 CHOSEN                PIC S9(9) COMP-5.
          05 OUT-BY                COMP-2.
          05 HOT                   PIC S9(9) COMP-5.
       01 REPORT-LINE.
          05 FOUND-CARTONS         PIC S9(9) COMP-5.
          05 FOUND-ITEMS           PIC S9(9) COMP-5.
       PROCEDURE DIVISION USING ACTOR-PLACES ACTOR-TURNS ACTOR-PAINTS
                                ACTOR-MORES ACTOR-FORMS STOCKROOM
                                REPORT-LINE.
       STACK-THE-SHELVES.
           COMPUTE ACTOR-TOTAL = RACKS * 2 * LEVELS * BAYS
           MOVE 0 TO N FOUND-CARTONS FOUND-ITEMS
           PERFORM VARYING RACK FROM 0 BY 1 UNTIL RACK >= RACKS
             PERFORM VARYING SIDE-NO FROM 0 BY 1 UNTIL SIDE-NO > 1
               PERFORM VARYING LEVEL-NO FROM 0 BY 1
                       UNTIL LEVEL-NO >= LEVELS
                 PERFORM ONE-CARTON VARYING BAY FROM 0 BY 1
                         UNTIL BAY >= BAYS
               END-PERFORM
             END-PERFORM
           END-PERFORM
           GOBACK.

       ONE-CARTON.
           COMPUTE R = FUNCTION INTEGER(N / 1024) + 1
           COMPUTE K = FUNCTION MOD(N, 1024) + 1
           PERFORM WHAT-IS-IN-IT
           PERFORM PUT-IT-ON-THE-SHELF
           PERFORM SHOW-HOW-IT-IS
           ADD 1 TO N.

      * Every number here comes from the carton's own.
       WHAT-IS-IN-IT.
           COMPUTE LUCK = FUNCTION MOD((N + 7) * 7919, 10007)
           COMPUTE LUCK = FUNCTION MOD(LUCK * LUCK + N, 9973)
           COMPUTE ITEM-NO = FUNCTION MOD(LUCK, 8) + 1
           COMPUTE QUANTITY = FUNCTION MOD(LUCK, 27) + 1
           COMPUTE WIDE = 0.76 + FUNCTION MOD(LUCK, 13) * 0.013
           COMPUTE HIGH = 0.46 + FUNCTION MOD(LUCK, 17) * 0.016
           COMPUTE DEEP = 0.74 + FUNCTION MOD(LUCK, 11) * 0.012.

      * Two rows of cartons to a rack, back to back.
       PUT-IT-ON-THE-SHELF.
           IF SIDE-NO = 0
               MOVE 1 TO LOOKS
               MOVE 0 TO TURN-Y(R, K)
               MOVE 1 TO TURN-W(R, K)
           ELSE
               MOVE -1 TO LOOKS
               MOVE 1 TO TURN-Y(R, K)
               MOVE 0 TO TURN-W(R, K)
           END-IF
           COMPUTE PLACE-X(R, K) = BAY - (BAYS - 1) / 2
           COMPUTE PLACE-Y(R, K) = 0.16 + LEVEL-NO * LEVEL-APART
                                 + HIGH / 2
           COMPUTE PLACE-Z(R, K) = (RACK - (RACKS - 1) / 2)
                   * RACK-APART + LOOKS * (0.48 + DEEP * 0.02)
      *    one place in thirty is empty
           MOVE 1 TO PLACE-SIZE(R, K)
           IF FUNCTION MOD(LUCK, 31) = 5
               MOVE 0 TO PLACE-SIZE(R, K)
           END-IF
           MOVE WIDE TO FORM-X(R, K)
           MOVE HIGH TO FORM-Y(R, K)
           MOVE DEEP TO FORM-Z(R, K).

       SHOW-HOW-IT-IS.
           COMPUTE LUCK = FUNCTION MOD(LUCK, 23)
           COMPUTE PAINT-R(R, K) = 0.40 + LUCK * 0.006
           COMPUTE PAINT-G(R, K) = 0.255 + LUCK * 0.004
           COMPUTE PAINT-B(R, K) = 0.135 + LUCK * 0.0015
           MOVE 0 TO PAINT-FLASH(R, K) CLEAR-BY
           MOVE 1 TO MORE-SHAPE(R, K)
           MOVE 0 TO MORE-GLOW(R, K)
           COMPUTE MORE-OWN(R, K) = N + 1
           COMPUTE MORE-AGE(R, K) = ITEM-NO + QUANTITY / 100
           IF WANTED > 0
               IF ITEM-NO = WANTED
                   MOVE 1 TO MORE-GLOW(R, K)
                   IF PLACE-SIZE(R, K) > 0
                       ADD 1 TO FOUND-CARTONS
                       ADD QUANTITY TO FOUND-ITEMS
                   END-IF
               ELSE
                   MOVE HOW-CLEAR TO CLEAR-BY
               END-IF
           END-IF
           IF N + 1 = HOT
               MOVE 1 TO PAINT-FLASH(R, K)
           END-IF
           IF N + 1 = CHOSEN
               COMPUTE PLACE-Z(R, K) = PLACE-Z(R, K)
                                     + LOOKS * OUT-BY * 0.95
               COMPUTE CLEAR-BY = OUT-BY * 0.86
           END-IF
           MOVE CLEAR-BY TO FORM-CLEAR(R, K).
