       IDENTIFICATION DIVISION.
       PROGRAM-ID. CARTON.
      *----------------------------------------------------------------
      * The pixel program of a carton: brown board with a strip of
      * tape, and on its two ends a white label with the carton's
      * number and a bar code of it, printed from cob3d's sheet of
      * letters by READ-THE-LETTER. One that is clear is thin glass
      * with a bright edge, so that thousands can be looked through.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       COPY AMBIENT.
       COPY FILMED.
       01 GLASS-LIGHT              COMP-1 VALUE 0.5.
          88 GLASS-LIGHT-RANGE     VALUE 0 THRU 3.
       01 FOUND-LIGHT              COMP-1 VALUE 0.35.
          88 FOUND-LIGHT-RANGE     VALUE 0 THRU 2.
       01 FOG-DEPTH                COMP-1 VALUE 90.
          88 FOG-DEPTH-RANGE       VALUE 10 THRU 400.
       LOCAL-STORAGE SECTION.
       COPY SHADING.
       COPY PRINTWS.
       01 U                        COMP-1.
       01 V                        COMP-1.
       01 LABEL-U                  COMP-1.
       01 LABEL-V                  COMP-1.
       01 PRINT-U                  COMP-1.
       01 EDGE                     COMP-1.
       01 FAR-OFF                  COMP-1.
       01 INKY                     COMP-1.
       01 SOFT                     COMP-1.
       01 CARTON-NO                PIC S9(9) COMP-5.
       01 DIGIT-NO                 PIC S9(9) COMP-5.
       01 POWER                    PIC S9(9) COMP-5.
       01 BAR                      PIC S9(9) COMP-5.
       LINKAGE SECTION.
       COPY SURFACE.
       COPY HANDED.
       COPY LETTERS.
       COPY LIGHTS.
       01 VIEW-SPREAD              COMP-1.
       01 FRAME.
          05 SCREEN-W              COMP-1.
          05 SCREEN-H              COMP-1.
       01 COLOR-OUT.
          05 OUT-R                 COMP-1.
          05 OUT-G                 COMP-1.
          05 OUT-B                 COMP-1.
          05 OUT-A                 COMP-1.
       PROCEDURE DIVISION USING SPOT FACING KIT TINT ON-SHAPE
                                SHAPE-FACING CORNERS-OFF COLOR-OUT.
       MAIN-LINE.
           PERFORM WHERE-ON-THE-FACE
           COMPUTE FAR-OFF = FUNCTION SQRT((EYE-X - SPOT-X) ** 2
                   + (EYE-Y - SPOT-Y) ** 2 + (EYE-Z - SPOT-Z) ** 2)
           COMPUTE FAR-OFF = FUNCTION EXP(0 - FAR-OFF / FOG-DEPTH)
           IF SF-CLEAR > 0.02
               PERFORM PAINT-THE-GLASS
           ELSE
               PERFORM PAINT-THE-BOARD
           END-IF
           GOBACK.

      * U goes across the face and V up it, from -0.5 to 0.5, and
      * EDGE is 1 along its rim.
       WHERE-ON-THE-FACE.
           EVALUATE TRUE
               WHEN FUNCTION ABS(SF-Z) > 0.5
                   COMPUTE U = ON-X * SF-Z
                   MOVE ON-Y TO V
               WHEN FUNCTION ABS(SF-X) > 0.5
                   COMPUTE U = 0 - ON-Z * SF-X
                   MOVE ON-Y TO V
               WHEN OTHER
                   MOVE ON-X TO U
                   MOVE ON-Z TO V
           END-EVALUATE
           COMPUTE EDGE = FUNCTION MAX(FUNCTION ABS(U),
                          FUNCTION ABS(V))
           COMPUTE EDGE = FUNCTION MAX(0, FUNCTION MIN(1,
                          (EDGE - 0.47) * 50)).

       PAINT-THE-GLASS.
           COMPUTE OUT-R = (0.10 + EDGE * 0.45) * GLASS-LIGHT
           COMPUTE OUT-G = (0.16 + EDGE * 0.75) * GLASS-LIGHT
           COMPUTE OUT-B = (0.22 + EDGE * 1.05) * GLASS-LIGHT
           IF KIT-FLASH > 0.5
               COMPUTE OUT-R = OUT-R + 0.3
               COMPUTE OUT-G = OUT-G + 0.2
           END-IF
           COMPUTE OUT-A = (1 - SF-CLEAR) * (0.5 + EDGE * 3)
           COMPUTE OUT-A = FUNCTION MIN(1, OUT-A) * FAR-OFF.

       PAINT-THE-BOARD.
           MOVE FACING-X TO SN-X
           MOVE FACING-Y TO SN-Y
           MOVE FACING-Z TO SN-Z
           MOVE TINT-R TO ALBEDO-R
           MOVE TINT-G TO ALBEDO-G
           MOVE TINT-B TO ALBEDO-B
           MOVE 0 TO METALNESS
           MOVE 0.85 TO ROUGHNESS
           COMPUTE OCCLUSION = KIT-SHADE * (1 - EDGE * 0.35)
           MOVE 0 TO GLOW-R GLOW-G GLOW-B
      *    tape over the middle
           IF FUNCTION ABS(U) < 0.055
               COMPUTE ALBEDO-R = ALBEDO-R * 1.25
               COMPUTE ALBEDO-G = ALBEDO-G * 1.2
               COMPUTE ALBEDO-B = ALBEDO-B * 1.1
               MOVE 0.35 TO ROUGHNESS
           END-IF
           IF FUNCTION ABS(SF-Z) > 0.5
               PERFORM PRINT-THE-LABEL
           END-IF
           COMPUTE GLOW-R = ALBEDO-R * (KIT-GLOW * FOUND-LIGHT
                          + KIT-FLASH * 0.5)
           COMPUTE GLOW-G = ALBEDO-G * (KIT-GLOW * FOUND-LIGHT
                          + KIT-FLASH * 0.5)
           COMPUTE GLOW-B = ALBEDO-B * (KIT-GLOW * FOUND-LIGHT
                          + KIT-FLASH * 0.5)
           PERFORM LIGHT-THE-SURFACE
           COMPUTE OUT-R = SHADE-R * FAR-OFF
           COMPUTE OUT-G = SHADE-G * FAR-OFF
           COMPUTE OUT-B = SHADE-B * FAR-OFF
           MOVE 1 TO OUT-A.

      * LABEL-U and LABEL-V are 0 to 1 across the label and down it.
       PRINT-THE-LABEL.
           COMPUTE LABEL-U = (U + 0.38) / 0.76
           COMPUTE LABEL-V = (0.30 - V) / 0.60
           IF LABEL-U > 0 AND LABEL-U < 1 AND LABEL-V > 0
              AND LABEL-V < 1
               MOVE 0 TO INKY
               COMPUTE CARTON-NO = TINT-OWN + 0.5
               MOVE 0.42 TO LETTER-TALL
               PERFORM MEASURE-THE-LETTERS
               IF LABEL-V < 0.66
                   PERFORM PRINT-THE-NUMBER
               ELSE
                   PERFORM PRINT-THE-BARS
               END-IF
               COMPUTE ALBEDO-R = 0.78 * (1 - INKY) + 0.02
               COMPUTE ALBEDO-G = 0.75 * (1 - INKY) + 0.02
               COMPUTE ALBEDO-B = 0.66 * (1 - INKY) + 0.03
               MOVE 0.6 TO ROUGHNESS
           END-IF.

      * Five digits, each in a fifth of the label's width.
       PRINT-THE-NUMBER.
           COMPUTE PRINT-U = (LABEL-U - 0.05) / 0.90 * 5
           IF PRINT-U > 0 AND PRINT-U < 5
               COMPUTE DIGIT-NO = FUNCTION INTEGER(PRINT-U)
               COMPUTE LETTER-ACROSS = PRINT-U - DIGIT-NO
               COMPUTE LETTER-ACROSS = 0.5 + (LETTER-ACROSS - 0.5)
                                     * 0.62
               COMPUTE LETTER-DOWN = LABEL-V / 0.66
               EVALUATE DIGIT-NO
                   WHEN 0 MOVE 10000 TO POWER
                   WHEN 1 MOVE 1000 TO POWER
                   WHEN 2 MOVE 100 TO POWER
                   WHEN 3 MOVE 10 TO POWER
                   WHEN OTHER MOVE 1 TO POWER
               END-EVALUATE
               COMPUTE LETTER-CELL = FUNCTION INTEGER(CARTON-NO
                                   / POWER)
               COMPUTE LETTER-CELL = 48 + FUNCTION MOD(LETTER-CELL, 10)
               PERFORM READ-THE-LETTER
               MOVE LETTER-INK TO INKY
           END-IF.

      * A bar for each bit of the number and its square. Too far off to
      * tell apart, they are grey.
       PRINT-THE-BARS.
           IF LABEL-U > 0.08 AND LABEL-U < 0.92 AND LABEL-V < 0.92
               COMPUTE BAR = (LABEL-U - 0.08) / 0.84 * 40
               COMPUTE POWER = FUNCTION MOD(CARTON-NO * (BAR + 3)
                             + BAR * BAR * 7, 11)
               IF POWER < 5
                   MOVE 1 TO INKY
               END-IF
               COMPUTE SOFT = FUNCTION MAX(0, FUNCTION MIN(1,
                              LETTER-DOTS * 0.35 - 0.4))
               COMPUTE INKY = INKY * (1 - SOFT) + 0.45 * SOFT
           END-IF.

       COPY LETTERING.
       COPY LIGHTING REPLACING ==PERFORM DEVELOP-THE-FILM== BY
                               ==CONTINUE==.
