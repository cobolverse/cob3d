       IDENTIFICATION DIVISION.
       PROGRAM-ID. STARFIELD.
      *----------------------------------------------------------------
      * The sky behind the star system: for each pixel, the way the
      * eye looks through it, and whether a star is there. Space is
      * cut into cells by that way, and each cell may have one star.
      * A band of dust goes all round.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 STAR-LIGHT               COMP-1 VALUE 1.6.
          88 STAR-LIGHT-RANGE      VALUE 0 THRU 5.
       01 DUST-LIGHT               COMP-1 VALUE 0.05.
          88 DUST-LIGHT-RANGE      VALUE 0 THRU 0.3.
       LOCAL-STORAGE SECTION.
       01 U                        COMP-1.
       01 V                        COMP-1.
       01 WAY-X                    COMP-1.
       01 WAY-Y                    COMP-1.
       01 WAY-Z                    COMP-1.
       01 MAG                      COMP-1.
       01 CELL-X                   COMP-1.
       01 CELL-Y                   COMP-1.
       01 CELL-Z                   COMP-1.
       01 FINE-NESS                COMP-1.
       01 LUCK                     COMP-1.
       01 LUCK-2                   COMP-1.
       01 LUCK-3                   COMP-1.
       01 STAR                     COMP-1.
       01 BAND                     COMP-1.
       01 LAYER-NO                 PIC S9(9) COMP-5.
       LINKAGE SECTION.
       COPY LOOK.
       01 FRAME.
          05 SCREEN-W              COMP-1.
          05 SCREEN-H              COMP-1.
       01 PIXEL.
          05 PIXEL-X               COMP-1.
          05 PIXEL-Y               COMP-1.
       01 COLOR-OUT.
          05 OUT-R                 COMP-1.
          05 OUT-G                 COMP-1.
          05 OUT-B                 COMP-1.
       PROCEDURE DIVISION USING LOOK FRAME PIXEL COLOR-OUT.
       LOOK-UP.
           COMPUTE U = (PIXEL-X / SCREEN-W - 0.5) * VIEW-SPREAD
                     * VIEW-ASPECT
           COMPUTE V = (PIXEL-Y / SCREEN-H - 0.5) * VIEW-SPREAD
           COMPUTE WAY-X = AHEAD-X + SIDE-X * U + OVER-X * V
           COMPUTE WAY-Y = AHEAD-Y + SIDE-Y * U + OVER-Y * V
           COMPUTE WAY-Z = AHEAD-Z + SIDE-Z * U + OVER-Z * V
           COMPUTE MAG = FUNCTION SQRT(WAY-X ** 2 + WAY-Y ** 2
                                     + WAY-Z ** 2)
           COMPUTE WAY-X = WAY-X / MAG
           COMPUTE WAY-Y = WAY-Y / MAG
           COMPUTE WAY-Z = WAY-Z / MAG
           COMPUTE BAND = WAY-X * 0.35 + WAY-Y * 0.9 - WAY-Z * 0.25
           COMPUTE BAND = FUNCTION EXP(0 - BAND * BAND * 14)
                  * (0.7 + 0.3 * FUNCTION SIN(WAY-X * 9 + WAY-Z * 7))
           COMPUTE OUT-R = 0.0015 + BAND * DUST-LIGHT * 0.55
           COMPUTE OUT-G = 0.0020 + BAND * DUST-LIGHT * 0.50
           COMPUTE OUT-B = 0.0050 + BAND * DUST-LIGHT * 0.85
           MOVE 45 TO FINE-NESS
           PERFORM VARYING LAYER-NO FROM 1 BY 1 UNTIL LAYER-NO > 2
               PERFORM FIND-A-STAR
               COMPUTE FINE-NESS = FINE-NESS * 2.1
           END-PERFORM
           GOBACK.

       FIND-A-STAR.
           COMPUTE CELL-X = FUNCTION INTEGER(WAY-X * FINE-NESS)
           COMPUTE CELL-Y = FUNCTION INTEGER(WAY-Y * FINE-NESS)
           COMPUTE CELL-Z = FUNCTION INTEGER(WAY-Z * FINE-NESS)
           COMPUTE LUCK = FUNCTION SIN(CELL-X * 12.99 + CELL-Y * 78.23
                        + CELL-Z * 37.72 + LAYER-NO) * 4375.85
           COMPUTE LUCK = LUCK - FUNCTION INTEGER(LUCK)
           IF LUCK > 0.95 - BAND * 0.10
               COMPUTE LUCK-2 = LUCK * 917.3
               COMPUTE LUCK-2 = LUCK-2 - FUNCTION INTEGER(LUCK-2)
               COMPUTE LUCK-3 = LUCK * 5731.7
               COMPUTE LUCK-3 = LUCK-3 - FUNCTION INTEGER(LUCK-3)
      *        How far this pixel is from the star, across the sky.
               COMPUTE U = (CELL-X + 0.3 + LUCK-2 * 0.4) / FINE-NESS
               COMPUTE V = (CELL-Y + 0.3 + LUCK-3 * 0.4) / FINE-NESS
               COMPUTE STAR = (CELL-Z + 0.5) / FINE-NESS
               COMPUTE MAG = FUNCTION SQRT(U * U + V * V + STAR * STAR)
               COMPUTE STAR = (U / MAG - WAY-X) ** 2
                            + (V / MAG - WAY-Y) ** 2
                            + (STAR / MAG - WAY-Z) ** 2
               COMPUTE MAG = VIEW-SPREAD / SCREEN-H
               COMPUTE STAR = FUNCTION EXP(0 - STAR / (MAG * MAG * 0.8))
                            * STAR-LIGHT * (0.15 + LUCK-2 * LUCK-2)
               COMPUTE OUT-R = OUT-R + STAR * (0.75 + LUCK-3 * 0.35)
               COMPUTE OUT-G = OUT-G + STAR * 0.88
               COMPUTE OUT-B = OUT-B + STAR * (1.15 - LUCK-3 * 0.4)
           END-IF.
