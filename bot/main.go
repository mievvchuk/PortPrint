package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type User struct {
	ID   int64
	Type string
}
type File struct {
	ID   string `json:"file_id"`
	Name string `json:"file_name"`
	Size int    `json:"file_size"`
}
type Message struct {
	MessageID int      `json:"message_id"`
	Reply     *Message `json:"reply_to_message"`
	Chat      User
	From      User
	Text      string
	Document  File
	Photo     []File
}
type Callback struct {
	ID, Data string
	From     User
	Message  Message
}
type Update struct {
	ID      int `json:"update_id"`
	Message Message
	Query   Callback `json:"callback_query"`
}
type Job struct {
	ID, Name, State, Layout string
	Pages                   int
}
type History struct {
	Jobs []Job
	Live bool
}

const local = "http://127.0.0.1:4317/api/jobs"

var pairingURL = "http://127.0.0.1:4317/api/pairing"
var pairingCode = regexp.MustCompile(`^[0-9]{6}$`)

var token = os.Getenv("BOT_TOKEN")
var client = &http.Client{Timeout: 110 * time.Second}

func request(method, url, owner, kind string, body io.Reader) ([]byte, error) {
	req, e := http.NewRequest(method, url, body)
	if e != nil {
		return nil, e
	}
	if owner != "" {
		req.Header.Set("Authorization", "Bearer "+os.Getenv("APP_KEY"))
		req.Header.Set("X-Owner", owner)
	}
	req.Header.Set("Content-Type", kind)
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return nil, fmt.Errorf("status %d", res.StatusCode)
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 20<<20+1))
	if len(b) > 20<<20 {
		return nil, fmt.Errorf("size")
	}
	return b, e
}

type Data = map[string]any

func telegram(method string, p Data, out any) error {
	b, _ := json.Marshal(p)
	body, e := request("POST", "https://api.telegram.org/bot"+token+"/"+method, "", "application/json", bytes.NewReader(b))
	if e != nil {
		return e
	}
	var r struct {
		OK     bool
		Result json.RawMessage
	}
	if json.Unmarshal(body, &r) != nil || !r.OK {
		return fmt.Errorf("telegram")
	}
	if out != nil {
		return json.Unmarshal(r.Result, out)
	}
	return nil
}
func say(id, text string) {
	if telegram("sendMessage", Data{"chat_id": id, "text": text}, nil) != nil {
		fmt.Println("sendMessage failed")
	}
}
func upload(url, owner, field, name string, b []byte, values map[string]string) ([]byte, error) {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	for k, v := range values {
		w.WriteField(k, v)
	}
	file, e := w.CreateFormFile(field, strings.NewReplacer("\r", "", "\n", "").Replace(name))
	if e != nil {
		return nil, e
	}
	file.Write(b)
	w.Close()
	return request("POST", url, owner, w.FormDataContentType(), &buf)
}
func download(file File) ([]byte, error) {
	var f struct {
		Path string `json:"file_path"`
	}
	if file.Size > 20<<20 || telegram("getFile", Data{"file_id": file.ID}, &f) != nil || f.Path == "" {
		return nil, fmt.Errorf("file")
	}
	return request("GET", "https://api.telegram.org/file/bot"+token+"/"+f.Path, "", "", nil)
}
func submit(id string, file File) error {
	b, e := download(file)
	if e != nil {
		return e
	}
	body, e := upload(local, id, "file", file.Name, b, nil)
	if e != nil {
		return e
	}
	var j Job
	if e = json.Unmarshal(body, &j); e != nil {
		return e
	}
	return preview(id, j, 1)
}
func button(text, data string) Data { return Data{"text": text, "callback_data": data} }
func keyboard(j Job, n int) string {
	rows := [][]Data{{button("Друкувати всі", "print/"+j.ID), button("Скасувати", "cancel/"+j.ID)}}
	if j.Layout != "" {
		rows[0][0] = button("Друкувати", "confirm/"+j.ID+"/"+j.Layout)
		rows = append(rows, []Data{button("Пропорції", "options/"+j.ID)})
	}
	var nav []Data
	if n > 1 {
		nav = append(nav, button("←", fmt.Sprintf("page/%s/%d", j.ID, n-1)))
	}
	if n < j.Pages {
		nav = append(nav, button("→", fmt.Sprintf("page/%s/%d", j.ID, n+1)))
	}
	if len(nav) > 0 {
		rows = append(rows, nav)
	}
	b, _ := json.Marshal(Data{"inline_keyboard": rows})
	return string(b)
}
func preview(id string, j Job, n int) error {
	return showPhoto(id, j, n, 0)
}
func showPhoto(id string, j Job, n, message int) error {
	b, e := request("GET", fmt.Sprintf("%s/%s/%d", local, j.ID, n)+layoutQuery(j), id, "", nil)
	if e != nil {
		return e
	}
	caption := fmt.Sprintf("A4 · %d/%d · %s", n, j.Pages, j.Name)
	if j.Layout != "" {
		caption += "\n" + layoutTitle(j.Layout)
	}
	if os.Getenv("PRINT_MODE") != "live" {
		caption = "ТЕСТ · " + caption
	}
	if message > 0 {
		media, _ := json.Marshal(Data{"type": "photo", "media": "attach://photo", "caption": caption})
		_, err := upload("https://api.telegram.org/bot"+token+"/editMessageMedia", "", "photo", "a4.jpg", b, map[string]string{"chat_id": id, "message_id": strconv.Itoa(message), "reply_markup": keyboard(j, n), "media": string(media)})
		if err == nil {
			return nil
		}
	}
	_, e = upload("https://api.telegram.org/bot"+token+"/sendPhoto", "", "photo", "a4.jpg", b, map[string]string{"chat_id": id, "reply_markup": keyboard(j, n), "caption": caption})
	return e
}
func history(id string) (History, error) {
	var h History
	b, e := request("GET", local, id, "", nil)
	if e == nil {
		e = json.Unmarshal(b, &h)
	}
	return h, e
}

var action = regexp.MustCompile("^(print|cancel|page)/([a-f0-9-]{36})(/[1-9][0-9]?)?$")

func click(id, data string) error {
	m := action.FindStringSubmatch(data)
	if m == nil {
		return fmt.Errorf("action")
	}
	if m[1] == "page" {
		h, e := history(id)
		if e != nil {
			return e
		}
		n, _ := strconv.Atoi(strings.TrimPrefix(m[3], "/"))
		for _, j := range h.Jobs {
			if j.ID == m[2] && j.State == "pending" && n > 0 && n <= j.Pages {
				return preview(id, j, n)
			}
		}
		return fmt.Errorf("page")
	}
	if m[3] != "" {
		return fmt.Errorf("suffix")
	}
	_, e := request("POST", local+"/"+m[2]+"/"+m[1], id, "", nil)
	if e == nil {
		if m[1] == "print" {
			say(id, "У черзі. Перевірити стан — /status")
		} else {
			say(id, "Скасовано")
		}
	}
	return e
}
func allowed(id string, chat User) bool {
	if !privateSender(id, chat) {
		return false
	}
	if strings.Contains(","+os.Getenv("ALLOWED_IDS")+",", ","+id+",") {
		return true
	}
	_, err := request("GET", pairingURL+"/access", id, "", nil)
	return err == nil
}
func privateSender(id string, chat User) bool {
	return chat.Type == "private" && chat.ID > 0 && id == strconv.FormatInt(chat.ID, 10)
}
func claim(id string, m Message) bool {
	code := strings.TrimSpace(m.Text)
	if !privateSender(id, m.Chat) || m.From.ID != m.Chat.ID || !pairingCode.MatchString(code) {
		return false
	}
	_, err := request("POST", pairingURL+"/claim", id, "text/plain", strings.NewReader(code))
	return err == nil
}
func handle(u Update) {
	q := u.Query
	if q.ID != "" {
		id := strconv.FormatInt(q.From.ID, 10)
		if !allowed(id, q.Message.Chat) {
			return
		}
		telegram("answerCallbackQuery", Data{"callback_query_id": q.ID}, nil)
		var err error
		if parts := layoutAction.FindStringSubmatch(q.Data); parts != nil {
			err = layoutClick(id, parts, q.Message.MessageID)
		} else if strings.HasPrefix(q.Data, "options/") && layoutAction.MatchString("layout/"+strings.TrimPrefix(q.Data, "options/")+"/menu") {
			err = telegram("editMessageReplyMarkup", Data{"chat_id": id, "message_id": q.Message.MessageID, "reply_markup": layoutMenu(strings.TrimPrefix(q.Data, "options/"))}, nil)
		} else {
			err = click(id, q.Data)
		}
		if err != nil {
			say(id, "Дія недоступна. Перевірте /status")
		}
		return
	}
	m := u.Message
	id := strconv.FormatInt(m.From.ID, 10)
	if !privateSender(id, m.Chat) {
		return
	}
	if pairingCode.MatchString(strings.TrimSpace(m.Text)) {
		if claim(id, m) {
			say(id, "Принтер підключено. Надішліть PDF або фото для перегляду на A4.")
		} else {
			say(id, "Код недійсний або вичерпано спроби. Отримайте новий код у панелі PortPrint на ПК.")
		}
		return
	}
	if m.Text == "/id" {
		say(id, id)
		return
	}
	if !allowed(id, m.Chat) {
		say(id, "Для підключення надішліть шість цифр з майстра встановлення або панелі PortPrint на ПК.")
		return
	}
	if m.Reply != nil && m.Text != "" && strconv.FormatInt(m.Reply.From.ID, 10) == strings.SplitN(token, ":", 2)[0] {
		if parts := sizePrompt.FindStringSubmatch(m.Reply.Text); parts != nil {
			message, _ := strconv.Atoi(parts[2])
			mode := customSize(m.Text)
			if mode == "" {
				say(id, "Вкажіть розмір від 1×1 до 190×277 мм. Повторно натисніть «Свій розмір, мм».")
			} else if updatePhoto(id, parts[1], mode, message) != nil {
				say(id, "Не вдалося змінити розмір. Перевірте /status.")
			}
			return
		}
	}
	if m.Text == "/status" {
		h, e := history(id)
		if e != nil {
			say(id, "Сервіс недоступний")
			return
		}
		text := "Останні завдання"
		if len(h.Jobs) == 0 {
			text = "Завдань немає"
		}
		for _, j := range h.Jobs[:min(5, len(h.Jobs))] {
			text += "\n" + j.Name + " · " + map[string]string{"pending": "Очікує", "queued": "У черзі", "sending": "Передача", "sent": "Передано Windows", "unknown": "Перевірте принтер", "cancelled": "Скасовано", "simulated": "Тест"}[j.State]
		}
		say(id, text)
		return
	}
	file := m.Document
	if len(m.Photo) > 0 {
		file = m.Photo[len(m.Photo)-1]
		file.Name = "photo.jpg"
	}
	if file.ID == "" {
		say(id, "Надішліть PDF, фото або офісний документ до 20 МБ та 20 сторінок. Перевірте A4 і підтвердьте друк. /status — історія")
		return
	}
	if submit(id, file) != nil {
		say(id, "Не вдалося підготувати перегляд. Перевірте /status, формат, розмір і доступність ПК.")
	}
}

var startHost func(bool) error

func main() {
	if startHost != nil && len(os.Args) == 2 && (os.Args[1] == "--service" || os.Args[1] == "--check-service") {
		if startHost(os.Args[1] == "--check-service") != nil {
			os.Exit(1)
		}
		return
	}
	poll()
}
func poll() {
	if token == "" || os.Getenv("APP_KEY") == "" {
		panic("missing configuration")
	}
	offset := 0
	for {
		var updates []Update
		if telegram("getUpdates", Data{"timeout": 30, "offset": offset, "allowed_updates": []string{"message", "callback_query"}}, &updates) != nil {
			fmt.Println("Polling unavailable")
			time.Sleep(5 * time.Second)
			continue
		}
		for _, u := range updates {
			offset = u.ID + 1
			handle(u)
		}
	}
}
