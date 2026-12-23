# 使い方：python3 -I tests/m7a-qr-shot.py shots/m7a-after-full.png
# m7a の QR 検査。スクリーンショット（画面そのまま。QR を切り出さない）を、独立した復号器（OpenCV の QRCodeDetector・ArUco 版）で読み、元の URL に戻るか確かめる。
# 全体 → 左の余白（幅 0〜25%・高さ 0〜60%）の順に試す。読めたら URL を出し、URL と同じなら終了コード 0。
import sys, cv2
URL = 'https://axsc-studio.github.io/axla-3d-bingo/card.html'
img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
if img is None:
    print('FAIL 画像が読めない', sys.argv[1]); sys.exit(2)
h, w = img.shape
regions = {'全体': img, '左余白': img[: int(h * 0.6), : int(w * 0.25)]}
for name, im in regions.items():
    for det_name, det in (('標準', cv2.QRCodeDetector()), ('ArUco', cv2.QRCodeDetectorAruco())):
        s, _, _ = det.detectAndDecode(im)
        if s:
            print(('PASS' if s == URL else 'FAIL'), name, det_name, s)
            sys.exit(0 if s == URL else 1)
print('FAIL どの領域・復号器でも読めない（%dx%d）' % (w, h)); sys.exit(1)
