      * SAMPLE: one paragraph that reads a texture between its
      * pixels (bilinear), with the texture's names left open. A
      * material COPYs it once for each texture, REPLACING
      * SAMPLE-THE-MAP, THE-MAP-W, THE-MAP-H and THE-MAP-R, -G, -B
      * and -A. It reads TEX-U and TEX-V, which wrap round, and
      * leaves what it read in TEXEL.
       SAMPLE-THE-MAP.
           COMPUTE TX = (TEX-U - FUNCTION INTEGER(TEX-U)) * THE-MAP-W
                      - 0.5
           COMPUTE TY = (TEX-V - FUNCTION INTEGER(TEX-V)) * THE-MAP-H
                      - 0.5
           COMPUTE X0 = FUNCTION INTEGER(TX)
           COMPUTE Y0 = FUNCTION INTEGER(TY)
           COMPUTE FX = TX - X0
           COMPUTE FY = TY - Y0
           COMPUTE X1 = FUNCTION MOD(X0 + 1, THE-MAP-W) + 1
           COMPUTE Y1 = FUNCTION MOD(Y0 + 1, THE-MAP-H) + 1
           COMPUTE X0 = FUNCTION MOD(X0, THE-MAP-W) + 1
           COMPUTE Y0 = FUNCTION MOD(Y0, THE-MAP-H) + 1
           COMPUTE TEXEL-R = (THE-MAP-R(Y0, X0) * (1 - FX)
                           + THE-MAP-R(Y0, X1) * FX) * (1 - FY)
                           + (THE-MAP-R(Y1, X0) * (1 - FX)
                           + THE-MAP-R(Y1, X1) * FX) * FY
           COMPUTE TEXEL-G = (THE-MAP-G(Y0, X0) * (1 - FX)
                           + THE-MAP-G(Y0, X1) * FX) * (1 - FY)
                           + (THE-MAP-G(Y1, X0) * (1 - FX)
                           + THE-MAP-G(Y1, X1) * FX) * FY
           COMPUTE TEXEL-B = (THE-MAP-B(Y0, X0) * (1 - FX)
                           + THE-MAP-B(Y0, X1) * FX) * (1 - FY)
                           + (THE-MAP-B(Y1, X0) * (1 - FX)
                           + THE-MAP-B(Y1, X1) * FX) * FY
           COMPUTE TEXEL-A = (THE-MAP-A(Y0, X0) * (1 - FX)
                           + THE-MAP-A(Y0, X1) * FX) * (1 - FY)
                           + (THE-MAP-A(Y1, X0) * (1 - FX)
                           + THE-MAP-A(Y1, X1) * FX) * FY.
