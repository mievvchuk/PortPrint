package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var layoutAction = regexp.MustCompile(`^(layout|confirm)/([a-f0-9-]{36})/(menu|custom|fit|cover|fill|1x1|2x3|3x4|4x5|3x2|4x3|16x9|m[1-9][0-9]{0,2}x[1-9][0-9]{0,2})$`)
var sizeText = regexp.MustCompile(`^([1-9][0-9]{0,2})\s*[xXхХ×*]\s*([1-9][0-9]{0,2})$`)
var sizePrompt = regexp.MustCompile(`#([a-f0-9-]{36})/([0-9]+)$`)

func layoutTitle(mode string) string {
	switch mode {
	case "fit":
		return "Вписано без обрізання"
	case "cover":
		return "Заповнення з обрізанням"
	case "fill":
		return "Розтягнуто на область друку"
	}
	if strings.HasPrefix(mode, "m") {
		return strings.ReplaceAll(mode[1:], "x", " × ") + " мм · кадрування"
	}
	return "Кадрування " + strings.ReplaceAll(mode, "x", ":")
}
func layoutMenu(job string) Data {
	option := func(label, mode string) Data { return button(label, "layout/"+job+"/"+mode) }
	return Data{"inline_keyboard": [][]Data{
		{option("Вписати повністю", "fit")},
		{option("Заповнити · обрізати", "cover"), option("Розтягнути", "fill")},
		{option("1:1", "1x1"), option("2:3", "2x3"), option("3:4", "3x4"), option("4:5", "4x5")},
		{option("3:2", "3x2"), option("4:3", "4x3"), option("16:9", "16x9")},
		{option("10 × 15 см", "m100x150"), option("Свій розмір, мм", "custom")},
		{button("← До перегляду", "layout/"+job+"/menu")},
	}}
}
func layoutQuery(j Job) string {
	if j.Layout == "" {
		return ""
	}
	return "?layout=" + j.Layout
}
func updatePhoto(id, job, mode string, message int) error {
	body, e := request("POST", local+"/"+job+"/layout/"+mode, id, "", nil)
	if e != nil {
		return e
	}
	var j Job
	if e = json.Unmarshal(body, &j); e != nil {
		return e
	}
	return showPhoto(id, j, 1, message)
}
func layoutClick(id string, parts []string, message int) error {
	job, mode := parts[2], parts[3]
	if parts[1] == "confirm" {
		_, e := request("POST", local+"/"+job+"/print?layout="+mode, id, "", nil)
		if e != nil {
			if h, err := history(id); err == nil {
				for _, j := range h.Jobs {
					if j.ID == job && j.State == "pending" && j.Layout != "" {
						say(id, "Макет змінився. Перевірте оновлений перегляд і підтвердьте друк ще раз.")
						return showPhoto(id, j, 1, message)
					}
				}
			}
			return e
		}
		say(id, "У черзі. Перевірити стан — /status")
		return nil
	}
	if mode == "custom" {
		return telegram("sendMessage", Data{"chat_id": id, "text": fmt.Sprintf("Введіть ширину × висоту в міліметрах, наприклад 100x150. Максимум 190×277. Зайві краї обріжуться по центру.\n#%s/%d", job, message), "reply_markup": Data{"force_reply": true, "input_field_placeholder": "100x150"}}, nil)
	}
	if mode == "menu" {
		h, e := history(id)
		if e != nil {
			return e
		}
		for _, j := range h.Jobs {
			if j.ID == job && j.State == "pending" && j.Layout != "" {
				return showPhoto(id, j, 1, message)
			}
		}
		return fmt.Errorf("unavailable")
	}
	return updatePhoto(id, job, mode, message)
}

func customSize(text string) string {
	parts := sizeText.FindStringSubmatch(strings.TrimSpace(text))
	if parts == nil {
		return ""
	}
	w, _ := strconv.Atoi(parts[1])
	h, _ := strconv.Atoi(parts[2])
	if w > 190 || h > 277 {
		return ""
	}
	return "m" + parts[1] + "x" + parts[2]
}
