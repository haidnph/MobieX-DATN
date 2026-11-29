<?php

namespace App\Services;

class VietnamAdministrativeService
{
    /**
     * Danh sách 63 tỉnh/thành phố và các quận/huyện tiêu biểu kèm các phường/xã đại diện.
     * Dùng để xác thực phân cấp hành chính (D-09 & TC-02.07).
     *
     * @var array<string, array<string, array<int, string>>>
     */
    protected static array $provinces = [
        'ha noi' => [
            'cau giay' => ['dich vong', 'dich vong hau', 'mai dich', 'nghia do', 'nghia tan', 'quan hoa', 'trung hoa', 'yen hoa'],
            'ba dinh' => ['cong vi', 'dien bien', 'doi can', 'giang vo', 'kim ma', 'lieu giai', 'ngoc ha', 'ngoc khanh', 'nguyen trung truc', 'phuc xa', 'quan thanh', 'thanh cong', 'truc bach', 'vinh phuc'],
            'dong da' => ['cat linh', 'hang bot', 'kham thien', 'khuong thuong', 'kim lien', 'lang ha', 'lang thuong', 'nam dong', 'nga tu so', 'o cho dua', 'phuong lien', 'phuong mai', 'quang trung', 'quoc tu giam', 'thinh quang', 'tho quan', 'trung liet', 'trung phung', 'trung tu', 'van chuong', 'van mieu'],
            'hoan kiem' => ['chuong duong', 'cua dong', 'cua nam', 'dong xuan', 'hang bac', 'hang bo', 'hang bong', 'hang buom', 'hang dao', 'hang gai', 'hang ma', 'hang trong', 'ly thai to', 'phan chu trinh', 'phuc tan', 'trang tien', 'tran hung dao'],
            'hai ba trung' => ['bach dang', 'bach khoa', 'bach mai', 'cau den', 'dong mac', 'dong nhan', 'dong tam', 'le dai hanh', 'minh khai', 'nguyen du', 'pham dinh ho', 'pho hue', 'quynh loi', 'quynh mai', 'thanh luong', 'thanh nhan', 'truong dinh', 'vinh tuy'],
            'thanh xuan' => ['ha dinh', 'khuong dinh', 'khuong mai', 'khuong trung', 'kim giang', 'nhan chinh', 'phuong liet', 'thanh xuan bac', 'thanh xuan nam', 'thanh xuan trung', 'thuong dinh'],
            'tay ho' => ['buoi', 'nhat tan', 'phu thuong', 'quang an', 'thuy khue', 'tu lien', 'xuan la', 'yen phu'],
            'long bien' => ['bo de', 'cu khoi', 'duc giang', 'gia thuy', 'giang bien', 'long bien', 'ngoc lam', 'ngoc thuy', 'phuc dong', 'phuc loi', 'sai dong', 'thach ban', 'thuong thanh', 'viet hung'],
            'hoang mai' => ['dai kim', 'dinh cong', 'giap bat', 'hoang liet', 'hoang van thu', 'linh nam', 'mai dong', 'tan mai', 'thanh tri', 'thinh liet', 'tran phu', 'tuong mai', 'vinh hung', 'yen so'],
            'nam tu liem' => ['cau dien', 'dai mo', 'me tri', 'my dinh 1', 'my dinh 2', 'phu do', 'tay mo', 'trung van', 'xuan phuong'],
            'bac tu liem' => ['co nhue 1', 'co nhue 2', 'dong ngac', 'duc thang', 'lien mac', 'minh khai', 'phu dien', 'phuc dien', 'tay tuu', 'thuy phuong', 'xuan dinh', 'xuan tao'],
            'ha dong' => ['bien giang', 'dong mai', 'duong noi', 'ha cau', 'kien hung', 'la khe', 'mo lao', 'nguyen trai', 'phu la', 'phu lam', 'phu luong', 'phuc la', 'quang trung', 'van quan', 'van phuc', 'yen nghia', 'yet kieu'],
        ],
        'ho chi minh' => [
            '1' => ['ben nghe', 'ben thanh', 'co giang', 'cau kho', 'cau ong lanh', 'da kao', 'nguyen cu trinh', 'nguyen thai binh', 'pham ngu lao', 'tan dinh'],
            '3' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 4', 'phuong 5', 'phuong 9', 'phuong 10', 'phuong 11', 'phuong 12', 'phuong 13', 'phuong 14'],
            '4' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 4', 'phuong 6', 'phuong 8', 'phuong 9', 'phuong 10', 'phuong 13', 'phuong 14', 'phuong 15', 'phuong 16', 'phuong 18'],
            '5' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 4', 'phuong 5', 'phuong 6', 'phuong 7', 'phuong 8', 'phuong 9', 'phuong 10', 'phuong 11', 'phuong 12', 'phuong 13', 'phuong 14'],
            '7' => ['binh thuan', 'phu my', 'phu thuan', 'tan hung', 'tan kieng', 'tan phong', 'tan phu', 'tan quy', 'tan thuan dong', 'tan thuan tay'],
            '10' => ['phuong 1', 'phuong 2', 'phuong 4', 'phuong 5', 'phuong 6', 'phuong 7', 'phuong 8', 'phuong 9', 'phuong 10', 'phuong 11', 'phuong 12', 'phuong 13', 'phuong 14', 'phuong 15'],
            'binh thanh' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 5', 'phuong 6', 'phuong 7', 'phuong 11', 'phuong 12', 'phuong 13', 'phuong 14', 'phuong 15', 'phuong 17', 'phuong 19', 'phuong 21', 'phuong 22', 'phuong 24', 'phuong 25', 'phuong 26', 'phuong 27', 'phuong 28'],
            'tan binh' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 4', 'phuong 5', 'phuong 6', 'phuong 7', 'phuong 8', 'phuong 9', 'phuong 10', 'phuong 11', 'phuong 12', 'phuong 13', 'phuong 14', 'phuong 15'],
            'phu nhuan' => ['phuong 1', 'phuong 2', 'phuong 3', 'phuong 4', 'phuong 5', 'phuong 7', 'phuong 8', 'phuong 9', 'phuong 10', 'phuong 11', 'phuong 13', 'phuong 15', 'phuong 17'],
            'thu duc' => ['binh chieu', 'binh tho', 'hiep binh chanh', 'hiep binh phuoc', 'linh chieu', 'linh dong', 'linh tay', 'linh trung', 'linh xuan', 'tam binh', 'tam phu', 'truong tho', 'thao dien', 'an phu'],
        ],
        'da nang' => [
            'hai chau' => ['hai chau 1', 'hai chau 2', 'thach thang', 'thanh binh', 'thuan phuoc', 'hoa cuong bac', 'hoa cuong nam', 'hoa thuan dong', 'hoa thuan tay', 'nam duong', 'phuoc ninh', 'binh thuan', 'binh hien'],
            'thanh khe' => ['an khe', 'chinh gian', 'hoa khe', 'tam thuan', 'tan chinh', 'thac gian', 'thanh khe dong', 'thanh khe tay', 'vinh trung', 'xuan ha'],
            'son tra' => ['an hai bac', 'an hai dong', 'an hai tay', 'man thai', 'nai hien dong', 'phuoc my', 'tho quang'],
            'ngu hanh son' => ['hoa hai', 'hoa quy', 'khue my', 'my an'],
            'lien chieu' => ['hoa hiep bac', 'hoa hiep nam', 'hoa khanh bac', 'hoa khanh nam', 'hoa minh'],
            'cam le' => ['hoa an', 'hoa phat', 'hoa tho dong', 'hoa tho tay', 'hoa xuan', 'khue trung'],
        ],
        'hai phong' => [
            'hong bang' => ['ha ly', 'hoang van thu', 'hung vuong', 'minh khai', 'phan boi chau', 'quan toan', 'so dau', 'thuong ly', 'trai chuoi'],
            'ngo quyen' => ['cau dat', 'cau tre', 'dang giang', 'dong khe', 'dong quoc binh', 'gia vien', 'lac vien', 'lam ha', 'may chai', 'may to', 'van my'],
            'le chan' => ['an bien', 'an duong', 'cat dai', 'dong hai', 'du hang', 'du hang kenh', 'hang kenh', 'ho nam', 'lam son', 'niem nghia', 'trai cau', 'tran nguyen han', 'vinh niem'],
        ],
        'can tho' => [
            'ninh kieu' => ['an binh', 'an cu', 'an hoa', 'an khanh', 'an nghiep', 'an phu', 'cai khe', 'hung loi', 'tan an', 'thoi binh', 'xuan khanh'],
            'cai rang' => ['ba lang', 'hung phu', 'hung thanh', 'le binh', 'phu thu', 'tan phu', 'yen binh'],
        ],
    ];

    /**
     * Danh sách 63 tỉnh/thành phố hợp lệ của Việt Nam (dạng chuẩn hóa không dấu).
     */
    protected static array $allValidProvinces = [
        'ha noi', 'ho chi minh', 'da nang', 'hai phong', 'can tho',
        'an giang', 'ba ria vung tau', 'bac giang', 'bac kan', 'bac lieu',
        'bac ninh', 'ben tre', 'binh dinh', 'binh duong', 'binh phuoc',
        'binh thuan', 'ca mau', 'cao bang', 'dak lak', 'dak nong',
        'dien bien', 'dong nai', 'dong thap', 'gia lai', 'ha giang',
        'ha nam', 'ha tinh', 'hai duong', 'hau giang', 'hoa binh',
        'hung yen', 'khanh hoa', 'kien giang', 'kon tum', 'lai chau',
        'lam dong', 'lang son', 'lao cai', 'long an', 'nam dinh',
        'nghe an', 'ninh binh', 'ninh thuan', 'phu tho', 'phu yen',
        'quang binh', 'quang nam', 'quang ngai', 'quang ninh', 'quang tri',
        'soc trang', 'son la', 'tay ninh', 'thai binh', 'thai nguyen',
        'thanh hoa', 'thua thien hue', 'tien giang', 'tra vinh', 'tuyen quang',
        'vinh long', 'vinh phuc', 'yen bai',
    ];

    /**
     * Chuẩn hóa chuỗi tiếng Việt: bỏ dấu, bỏ tiền tố hành chính (thành phố, tỉnh, quận, huyện, phường, xã...), bỏ khoảng trắng thừa.
     */
    public static function normalize(string $string): string
    {
        $str = mb_strtolower(trim($string), 'UTF-8');

        // Bỏ dấu tiếng Việt
        $unicode = [
            'a' => 'á|à|ả|ã|ạ|ă|ắ|ặ|ằ|ẳ|ẵ|â|ấ|ầ|ẩ|ẫ|ậ',
            'd' => 'đ',
            'e' => 'é|è|ẻ|ẽ|ẹ|ê|ế|ề|ể|ễ|ệ',
            'i' => 'í|ì|ỉ|ĩ|ị',
            'o' => 'ó|ò|ỏ|õ|ọ|ô|ố|ồ|ổ|ỗ|ộ|ơ|ớ|ờ|ở|ỡ|ợ',
            'u' => 'ú|ù|ủ|ũ|ụ|ư|ứ|ừ|ử|ữ|ự',
            'y' => 'ý|ỳ|ỷ|ỹ|ỵ',
        ];

        foreach ($unicode as $nonAccent => $accent) {
            $str = preg_replace("/($accent)/i", $nonAccent, $str);
        }

        // Thay thế ký tự đặc biệt
        $str = preg_replace('/[^\w\s]/u', ' ', $str);

        // Bỏ các tiền tố hành chính thông dụng
        $prefixes = [
            '/^(thanh pho|tp|tinh)\s+/i',
            '/^(quan|huyen|thi xa|tx|tp)\s+/i',
            '/^(phuong|xa|thi tran|tt)\s+/i',
        ];

        foreach ($prefixes as $prefix) {
            $str = preg_replace($prefix, '', $str);
        }

        // Bỏ khoảng trắng thừa
        $str = preg_replace('/\s+/', ' ', trim($str));

        // Alias đặc biệt
        if (in_array($str, ['hcm', 'sai gon', 'tp hcm', 'tphcm'], true)) {
            return 'ho chi minh';
        }
        if (in_array($str, ['hn'], true)) {
            return 'ha noi';
        }

        return $str;
    }

    /**
     * Kiểm tra và trả về lỗi phân cấp nếu có:
     * - Thành phố không thuộc Việt Nam
     * - Quận/Huyện không thuộc Thành phố
     * - Phường/Xã không thuộc Quận/Huyện
     *
     * @return array<string, string> Mảng lỗi theo tên trường ['city' => ..., 'district' => ..., 'ward' => ...]
     */
    public static function validateHierarchy(string $city, string $district, string $ward): array
    {
        $errors = [];

        $normCity = self::normalize($city);
        $normDistrict = self::normalize($district);
        $normWard = self::normalize($ward);

        // 1. Kiểm tra thành phố hợp lệ tại Việt Nam
        $isValidCity = false;
        foreach (self::$allValidProvinces as $validProvince) {
            if ($normCity === $validProvince || str_contains($normCity, $validProvince) || str_contains($validProvince, $normCity)) {
                $isValidCity = true;
                $normCity = $validProvince;
                break;
            }
        }

        if (! $isValidCity) {
            $errors['city'] = 'Tỉnh / Thành phố không hợp lệ hoặc không thuộc Việt Nam.';

            return $errors;
        }

        // 2. Kiểm tra district thuộc city nếu có dữ liệu chi tiết
        $cityDistricts = self::$provinces[$normCity] ?? null;

        // Nếu district này thuộc về một thành phố KHÁC trong danh sách provinces
        foreach (self::$provinces as $otherCity => $otherDistricts) {
            if ($otherCity !== $normCity && array_key_exists($normDistrict, $otherDistricts)) {
                // District này chắc chắn thuộc thành phố khác!
                $errors['district'] = 'Quận / Huyện không thuộc Tỉnh / Thành phố đã chọn.';
                break;
            }
        }

        if (isset($errors['district'])) {
            return $errors;
        }

        // 3. Kiểm tra ward thuộc district nếu có dữ liệu chi tiết
        if ($cityDistricts && isset($cityDistricts[$normDistrict])) {
            $validWards = $cityDistricts[$normDistrict];
            $wardMatched = false;
            foreach ($validWards as $validWard) {
                if ($normWard === $validWard || str_contains($normWard, $validWard) || str_contains($validWard, $normWard)) {
                    $wardMatched = true;
                    break;
                }
            }

            // Nếu không khớp với ward của district hiện tại, kiểm tra xem ward này có thuộc quận khác không
            if (! $wardMatched) {
                $belongsOtherDistrict = false;
                foreach (self::$provinces as $c => $districts) {
                    foreach ($districts as $d => $wards) {
                        if ($d !== $normDistrict) {
                            foreach ($wards as $w) {
                                if ($normWard === $w || str_contains($normWard, $w) || str_contains($w, $normWard)) {
                                    $belongsOtherDistrict = true;
                                    break 3;
                                }
                            }
                        }
                    }
                }

                if ($belongsOtherDistrict) {
                    $errors['ward'] = 'Phường / Xã không thuộc Quận / Huyện đã chọn.';
                }
            }
        }

        return $errors;
    }
}
