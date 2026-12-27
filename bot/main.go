package main
import("bytes";"encoding/json";"fmt";"io";"mime/multipart";"net/http";"os";"regexp";"strconv";"strings";"time")
type User struct{ID int64;Type string}
type File struct{ID string `json:"file_id"`;Name string `json:"file_name"`;Size int `json:"file_size"`}
type Message struct{Chat User;From User;Text string;Document File;Photo []File}
type Callback struct{ID,Data string;From User;Message Message}
type Update struct{ID int `json:"update_id"`;Message Message;Query Callback `json:"callback_query"`}
type Job struct{ID,Name,State string;Pages int}
type History struct{Jobs []Job;Live bool}
const local="http://127.0.0.1:4317/api/jobs"
var token=os.Getenv("BOT_TOKEN")
var client=&http.Client{Timeout:110*time.Second}
