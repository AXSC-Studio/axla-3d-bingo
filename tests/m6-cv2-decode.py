# tests/m6-qr.test.mjs から呼ぶ。引数：PGM ファイルのあるフォルダ。各ファイルを OpenCV の QRCodeDetector で復号し「名前<TAB>文字列」を出す。
import sys, os, cv2
d = sys.argv[1]
det = cv2.QRCodeDetector()
for f in sorted(os.listdir(d)):
    if f.endswith('.pgm'):
        img = cv2.imread(os.path.join(d, f), cv2.IMREAD_GRAYSCALE)
        s, _, _ = det.detectAndDecode(img)
        if not s:  # 標準の検出器は、OpenCV 自身が作った v8 でも読めないことがある。ArUco 版で読み直す（別実装の復号器のまま）
            s, _, _ = cv2.QRCodeDetectorAruco().detectAndDecode(img)
        print(f[:-4] + '\t' + s.replace('\n', '\\n'))
