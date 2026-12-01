#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 小学英语资料包生成器

依据《义务教育英语课程标准（2022 年版）》小学阶段口径组织词表：
  · 掌握（required）：小学毕业需初步运用的核心主题词
  · 了解（recommended）：可接触的主题拓展词，认读理解即可
单词、中文义项与例句均为教学仿真自研内容，不照搬教材原文或真题。

用法：python tools/build_primary_pack.py
输出：data/packs/primary/*.json
"""
import os
import json
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'packs', 'primary')

# 格式：词|音标|中文义项|词性|英文例句|中文翻译|层级(R=掌握 K=了解)|主题
ROWS = """
one|wʌn|一|num.|I have one red apple.|我有一个红苹果。|R|数字与计数
two|tuː|二|num.|There are two books on the desk.|桌上有两本书。|R|数字与计数
three|θriː|三|num.|I can see three birds.|我能看见三只鸟。|R|数字与计数
four|fɔː|四|num.|My sister is four years old.|我妹妹四岁了。|R|数字与计数
five|faɪv|五|num.|Give me five pencils, please.|请给我五支铅笔。|R|数字与计数
six|sɪks|六|num.|We have six classes today.|我们今天有六节课。|R|数字与计数
seven|ˈsevn|七|num.|The clock shows seven.|钟显示七点。|R|数字与计数
eight|eɪt|八|num.|There are eight students here.|这里有八个学生。|R|数字与计数
nine|naɪn|九|num.|I go to bed at nine.|我九点上床睡觉。|R|数字与计数
ten|ten|十|num.|I can count to ten.|我能数到十。|R|数字与计数
eleven|ɪˈlevn|十一|num.|Eleven boys play football.|十一个男孩踢足球。|R|数字与计数
twelve|twelv|十二|num.|A year has twelve months.|一年有十二个月。|R|数字与计数
twenty|ˈtwenti|二十|num.|My class has twenty students.|我们班有二十名学生。|R|数字与计数
thirty|ˈθɜːti|三十|num.|Thirty books are on the shelf.|书架上有三十本书。|R|数字与计数
first|fɜːst|第一|num.|He is the first in the race.|他在比赛中得了第一。|K|数字与计数
second|ˈsekənd|第二|num.|The second lesson is music.|第二节课是音乐。|K|数字与计数
hundred|ˈhʌndrəd|一百|num.|The book has one hundred pages.|这本书有一百页。|K|数字与计数
red|red|红色|adj.|The apple is red.|这个苹果是红色的。|R|颜色
blue|bluː|蓝色|adj.|The sky is blue.|天空是蓝色的。|R|颜色
green|ɡriːn|绿色|adj.|The leaves are green.|树叶是绿色的。|R|颜色
yellow|ˈjeləʊ|黄色|adj.|I like the yellow sun.|我喜欢黄色的太阳。|R|颜色
black|blæk|黑色|adj.|My cat is black.|我的猫是黑色的。|R|颜色
white|waɪt|白色|adj.|The snow is white.|雪是白色的。|R|颜色
brown|braʊn|棕色|adj.|The desk is brown.|这张桌子是棕色的。|R|颜色
orange|ˈɒrɪndʒ|橙色；橙子|adj./n.|The orange is sweet.|这个橙子很甜。|R|颜色
pink|pɪŋk|粉色|adj.|She has a pink bag.|她有一个粉色的包。|K|颜色
purple|ˈpɜːpl|紫色|adj.|The flower is purple.|这朵花是紫色的。|K|颜色
grey|ɡreɪ|灰色|adj.|The sky is grey today.|今天天空是灰色的。|K|颜色
father|ˈfɑːðə|父亲|n.|My father is a doctor.|我爸爸是医生。|R|家人与朋友
mother|ˈmʌðə|母亲|n.|My mother cooks well.|我妈妈做饭很好。|R|家人与朋友
dad|dæd|爸爸|n.|Dad plays with me.|爸爸和我一起玩。|R|家人与朋友
mum|mʌm|妈妈|n.|Mum makes breakfast.|妈妈做早餐。|R|家人与朋友
parent|ˈpeərənt|父或母|n.|My parents love me.|我的父母爱我。|R|家人与朋友
grandfather|ˈɡrænfɑːðə|祖父|n.|My grandfather reads a newspaper.|我爷爷看报纸。|R|家人与朋友
grandmother|ˈɡrænmʌðə|祖母|n.|My grandmother makes cakes.|我奶奶做蛋糕。|R|家人与朋友
brother|ˈbrʌðə|兄弟|n.|My brother is tall.|我哥哥很高。|R|家人与朋友
sister|ˈsɪstə|姐妹|n.|My sister likes music.|我姐姐喜欢音乐。|R|家人与朋友
uncle|ˈʌŋkl|叔叔|n.|My uncle lives in Beijing.|我叔叔住在北京。|R|家人与朋友
aunt|ɑːnt|阿姨|n.|My aunt has a son.|我阿姨有一个儿子。|R|家人与朋友
cousin|ˈkʌzn|堂表兄弟姐妹|n.|My cousin is my friend.|我的表弟是我的朋友。|K|家人与朋友
family|ˈfæməli|家庭|n.|I love my family.|我爱我的家庭。|R|家人与朋友
friend|frend|朋友|n.|She is my best friend.|她是我最好的朋友。|R|家人与朋友
baby|ˈbeɪbi|婴儿|n.|The baby is sleeping.|婴儿在睡觉。|K|家人与朋友
school|skuːl|学校|n.|I go to school by bus.|我坐公交车上学。|R|学校与文具
teacher|ˈtiːtʃə|老师|n.|Our teacher is kind.|我们的老师很和蔼。|R|学校与文具
student|ˈstjuːdnt|学生|n.|I am a student.|我是一名学生。|R|学校与文具
classroom|ˈklɑːsruːm|教室|n.|Our classroom is bright.|我们的教室很明亮。|R|学校与文具
desk|desk|书桌|n.|My book is on the desk.|我的书在书桌上。|R|学校与文具
chair|tʃeə|椅子|n.|Please sit on the chair.|请坐在椅子上。|R|学校与文具
book|bʊk|书|n.|I read a book every day.|我每天读一本书。|R|学校与文具
pencil|ˈpensl|铅笔|n.|This is my pencil.|这是我的铅笔。|R|学校与文具
pen|pen|钢笔|n.|I write with a pen.|我用钢笔写字。|R|学校与文具
ruler|ˈruːlə|尺子|n.|Can I use your ruler?|我能用一下你的尺子吗？|R|学校与文具
eraser|ɪˈreɪzə|橡皮|n.|My eraser is small.|我的橡皮很小。|R|学校与文具
bag|bæɡ|书包；袋子|n.|My bag is heavy.|我的书包很重。|R|学校与文具
notebook|ˈnəʊtbʊk|笔记本|n.|I write in my notebook.|我在笔记本上写字。|K|学校与文具
library|ˈlaɪbrəri|图书馆|n.|We read in the library.|我们在图书馆读书。|R|学校与文具
playground|ˈpleɪɡraʊnd|操场|n.|The children play on the playground.|孩子们在操场上玩。|R|学校与文具
lesson|ˈlesn|课|n.|The lesson is interesting.|这节课很有趣。|R|学校与文具
class|klɑːs|班级；课|n.|Our class has twenty students.|我们班有二十名学生。|R|学校与文具
homework|ˈhəʊmwɜːk|家庭作业|n.|I do my homework at home.|我在家做作业。|R|学校与文具
blackboard|ˈblækbɔːd|黑板|n.|The teacher writes on the blackboard.|老师在黑板上写字。|K|学校与文具
computer|kəmˈpjuːtə|电脑|n.|I use a computer to learn.|我用电脑学习。|R|学校与文具
cat|kæt|猫|n.|The cat is sleeping.|猫在睡觉。|R|动物
dog|dɒɡ|狗|n.|My dog can run fast.|我的狗跑得很快。|R|动物
bird|bɜːd|鸟|n.|A bird is in the tree.|树上有一只鸟。|R|动物
fish|fɪʃ|鱼|n.|The fish can swim.|鱼会游泳。|R|动物
rabbit|ˈræbɪt|兔子|n.|The rabbit has long ears.|兔子有长耳朵。|R|动物
monkey|ˈmʌŋki|猴子|n.|The monkey likes bananas.|猴子喜欢香蕉。|R|动物
tiger|ˈtaɪɡə|老虎|n.|The tiger is strong.|老虎很强壮。|R|动物
lion|ˈlaɪən|狮子|n.|The lion is the king of animals.|狮子是动物之王。|R|动物
elephant|ˈelɪfənt|大象|n.|The elephant is very big.|大象非常大。|R|动物
panda|ˈpændə|熊猫|n.|The panda is cute.|熊猫很可爱。|R|动物
bear|beə|熊|n.|The bear is brown.|这只熊是棕色的。|R|动物
horse|hɔːs|马|n.|I can ride a horse.|我会骑马。|R|动物
cow|kaʊ|奶牛|n.|The cow gives us milk.|奶牛给我们牛奶。|R|动物
pig|pɪɡ|猪|n.|The pig is eating.|猪在吃东西。|R|动物
duck|dʌk|鸭子|n.|The duck can swim.|鸭子会游泳。|R|动物
chicken|ˈtʃɪkɪn|鸡|n.|The chicken is small.|这只鸡很小。|R|动物
sheep|ʃiːp|绵羊|n.|The sheep are white.|绵羊是白色的。|R|动物
mouse|maʊs|老鼠|n.|The mouse is afraid.|老鼠很害怕。|K|动物
snake|sneɪk|蛇|n.|The snake is long.|蛇很长。|K|动物
frog|frɒɡ|青蛙|n.|The frog can jump.|青蛙会跳。|K|动物
zoo|zuː|动物园|n.|We go to the zoo on Sunday.|我们周日去动物园。|R|动物
animal|ˈænɪml|动物|n.|A dog is an animal.|狗是一种动物。|R|动物
apple|ˈæpl|苹果|n.|I eat an apple after lunch.|午饭后我吃一个苹果。|R|食物与饮料
banana|bəˈnɑːnə|香蕉|n.|Bananas are yellow.|香蕉是黄色的。|R|食物与饮料
pear|peə|梨|n.|This pear is sweet.|这个梨很甜。|R|食物与饮料
grape|ɡreɪp|葡萄|n.|I like purple grapes.|我喜欢紫葡萄。|R|食物与饮料
watermelon|ˈwɔːtəmelən|西瓜|n.|The watermelon is big.|这个西瓜很大。|K|食物与饮料
bread|bred|面包|n.|I have bread for breakfast.|我早餐吃面包。|R|食物与饮料
rice|raɪs|米饭|n.|We eat rice for lunch.|我们午饭吃米饭。|R|食物与饮料
noodles|ˈnuːdlz|面条|n.|I like noodles very much.|我非常喜欢面条。|R|食物与饮料
egg|eɡ|鸡蛋|n.|She eats an egg every morning.|她每天早上吃一个鸡蛋。|R|食物与饮料
milk|mɪlk|牛奶|n.|Drink a glass of milk.|喝一杯牛奶。|R|食物与饮料
water|ˈwɔːtə|水|n.|Please give me some water.|请给我一些水。|R|食物与饮料
juice|dʒuːs|果汁|n.|The juice is sweet.|果汁很甜。|R|食物与饮料
tea|tiː|茶|n.|My father drinks tea.|我爸爸喝茶。|R|食物与饮料
cake|keɪk|蛋糕|n.|We have a birthday cake.|我们有一个生日蛋糕。|R|食物与饮料
hamburger|ˈhæmbɜːɡə|汉堡包|n.|He likes hamburgers.|他喜欢汉堡包。|K|食物与饮料
sandwich|ˈsænwɪdʒ|三明治|n.|I make a sandwich.|我做一个三明治。|K|食物与饮料
meat|miːt|肉|n.|The cat likes meat.|猫喜欢吃肉。|R|食物与饮料
beef|biːf|牛肉|n.|We have beef for dinner.|我们晚饭吃牛肉。|K|食物与饮料
vegetable|ˈvedʒtəbl|蔬菜|n.|Vegetables are good for us.|蔬菜对我们有好处。|R|食物与饮料
potato|pəˈteɪtəʊ|土豆|n.|The potato is brown.|这个土豆是棕色的。|R|食物与饮料
tomato|təˈmɑːtəʊ|西红柿|n.|I like red tomatoes.|我喜欢红西红柿。|R|食物与饮料
carrot|ˈkærət|胡萝卜|n.|Rabbits like carrots.|兔子喜欢胡萝卜。|K|食物与饮料
soup|suːp|汤|n.|The soup is hot.|汤很烫。|R|食物与饮料
sugar|ˈʃʊɡə|糖|n.|Do not eat too much sugar.|不要吃太多糖。|K|食物与饮料
breakfast|ˈbrekfəst|早餐|n.|I have breakfast at seven.|我七点吃早餐。|R|食物与饮料
lunch|lʌntʃ|午餐|n.|We have lunch at school.|我们在学校吃午餐。|R|食物与饮料
dinner|ˈdɪnə|晚餐|n.|Dinner is ready.|晚餐准备好了。|R|食物与饮料
head|hed|头|n.|Touch your head.|摸摸你的头。|R|身体部位
face|feɪs|脸|n.|Wash your face.|洗洗脸。|R|身体部位
eye|aɪ|眼睛|n.|She has big eyes.|她有大眼睛。|R|身体部位
ear|ɪə|耳朵|n.|Rabbits have long ears.|兔子有长耳朵。|R|身体部位
nose|nəʊz|鼻子|n.|The dog has a black nose.|这只狗有黑鼻子。|R|身体部位
mouth|maʊθ|嘴|n.|Open your mouth.|张开嘴。|R|身体部位
tooth|tuːθ|牙齿|n.|Brush your teeth every day.|每天刷牙。|R|身体部位
hair|heə|头发|n.|Her hair is long.|她的头发很长。|R|身体部位
hand|hænd|手|n.|Wash your hands before eating.|饭前洗手。|R|身体部位
arm|ɑːm|手臂|n.|My arm hurts.|我的手臂疼。|R|身体部位
leg|leɡ|腿|n.|The bird has two legs.|这只鸟有两条腿。|R|身体部位
foot|fʊt|脚|n.|My foot is small.|我的脚很小。|R|身体部位
body|ˈbɒdi|身体|n.|Keep your body clean.|保持身体干净。|K|身体部位
shirt|ʃɜːt|衬衫|n.|He wears a white shirt.|他穿着白衬衫。|R|服装
coat|kəʊt|外套|n.|Put on your coat.|穿上你的外套。|R|服装
jacket|ˈdʒækɪt|夹克|n.|The jacket is blue.|这件夹克是蓝色的。|R|服装
sweater|ˈswetə|毛衣|n.|My sweater is warm.|我的毛衣很暖和。|R|服装
dress|dres|连衣裙|n.|She has a new dress.|她有一条新裙子。|R|服装
skirt|skɜːt|短裙|n.|The skirt is pink.|这条短裙是粉色的。|R|服装
trousers|ˈtraʊzəz|裤子|n.|These trousers are long.|这条裤子很长。|R|服装
shoes|ʃuːz|鞋|n.|My shoes are new.|我的鞋是新的。|R|服装
socks|sɒks|袜子|n.|I have white socks.|我有白袜子。|R|服装
hat|hæt|帽子|n.|Take off your hat.|摘下你的帽子。|R|服装
scarf|skɑːf|围巾|n.|The scarf is soft.|围巾很柔软。|K|服装
home|həʊm|家|n.|I go home after school.|放学后我回家。|R|家与房间
house|haʊs|房子|n.|Their house is big.|他们的房子很大。|R|家与房间
room|ruːm|房间|n.|This is my room.|这是我的房间。|R|家与房间
bedroom|ˈbedruːm|卧室|n.|My bedroom is clean.|我的卧室很干净。|R|家与房间
kitchen|ˈkɪtʃɪn|厨房|n.|Mum is in the kitchen.|妈妈在厨房里。|R|家与房间
bathroom|ˈbɑːθruːm|浴室|n.|The bathroom is small.|浴室很小。|K|家与房间
door|dɔː|门|n.|Please close the door.|请关门。|R|家与房间
window|ˈwɪndəʊ|窗户|n.|Open the window, please.|请打开窗户。|R|家与房间
bed|bed|床|n.|The cat is on the bed.|猫在床上。|R|家与房间
table|ˈteɪbl|桌子|n.|We eat at the table.|我们在桌边吃饭。|R|家与房间
sofa|ˈsəʊfə|沙发|n.|Dad sits on the sofa.|爸爸坐在沙发上。|R|家与房间
clock|klɒk|时钟|n.|The clock is on the wall.|时钟在墙上。|R|家与房间
key|kiː|钥匙|n.|I have the door key.|我有门钥匙。|R|家与房间
cup|kʌp|杯子|n.|This is my cup.|这是我的杯子。|R|家与房间
bowl|bəʊl|碗|n.|The bowl is full.|碗是满的。|K|家与房间
plate|pleɪt|盘子|n.|Put the cake on the plate.|把蛋糕放在盘子上。|K|家与房间
spoon|spuːn|勺子|n.|I eat soup with a spoon.|我用勺子喝汤。|K|家与房间
bus|bʌs|公共汽车|n.|I go to school by bus.|我坐公交车上学。|R|交通出行
car|kɑː|小汽车|n.|My father has a car.|我爸爸有一辆汽车。|R|交通出行
bike|baɪk|自行车|n.|I ride a bike to the park.|我骑自行车去公园。|R|交通出行
train|treɪn|火车|n.|The train is long.|火车很长。|R|交通出行
plane|pleɪn|飞机|n.|The plane can fly high.|飞机能飞得很高。|R|交通出行
ship|ʃɪp|轮船|n.|The ship is on the sea.|轮船在海上。|R|交通出行
boat|bəʊt|小船|n.|We row a boat.|我们划船。|K|交通出行
taxi|ˈtæksi|出租车|n.|Let's take a taxi.|我们打车吧。|K|交通出行
road|rəʊd|道路|n.|The road is busy.|这条路很繁忙。|R|交通出行
street|striːt|街道|n.|There are trees on the street.|街上有树。|R|交通出行
station|ˈsteɪʃn|车站|n.|We wait at the station.|我们在车站等车。|K|交通出行
ticket|ˈtɪkɪt|票|n.|I have a bus ticket.|我有一张公交票。|K|交通出行
driver|ˈdraɪvə|司机|n.|The driver is careful.|司机很小心。|R|交通出行
weather|ˈweðə|天气|n.|How is the weather today?|今天天气怎么样？|R|天气与季节
sunny|ˈsʌni|晴朗的|adj.|It is a sunny day.|这是一个晴天。|R|天气与季节
rainy|ˈreɪni|下雨的|adj.|It is rainy today.|今天下雨。|R|天气与季节
windy|ˈwɪndi|有风的|adj.|It is windy outside.|外面有风。|R|天气与季节
cloudy|ˈklaʊdi|多云的|adj.|The sky is cloudy.|天空多云。|R|天气与季节
snowy|ˈsnəʊi|下雪的|adj.|It is a snowy morning.|这是一个下雪的早晨。|K|天气与季节
hot|hɒt|热的|adj.|The water is hot.|水很热。|R|天气与季节
cold|kəʊld|冷的|adj.|It is cold in winter.|冬天很冷。|R|天气与季节
warm|wɔːm|温暖的|adj.|Spring is warm.|春天很暖和。|R|天气与季节
cool|kuːl|凉爽的|adj.|Autumn is cool.|秋天很凉爽。|R|天气与季节
spring|sprɪŋ|春天|n.|Flowers come out in spring.|春天花开了。|R|天气与季节
summer|ˈsʌmə|夏天|n.|Summer is hot and sunny.|夏天又热又晴。|R|天气与季节
autumn|ˈɔːtəm|秋天|n.|Leaves fall in autumn.|秋天树叶落下。|R|天气与季节
winter|ˈwɪntə|冬天|n.|We play in the snow in winter.|冬天我们在雪里玩。|R|天气与季节
rain|reɪn|雨|n.|The rain is heavy.|雨很大。|R|天气与季节
snow|snəʊ|雪|n.|The snow is white.|雪是白色的。|R|天气与季节
wind|wɪnd|风|n.|The wind is strong.|风很大。|K|天气与季节
sun|sʌn|太阳|n.|The sun is bright.|太阳很明亮。|R|天气与季节
English|ˈɪŋɡlɪʃ|英语|n.|I learn English at school.|我在学校学英语。|R|学科与活动
Chinese|ˌtʃaɪˈniːz|语文；中文|n.|We have Chinese class today.|我们今天有语文课。|R|学科与活动
maths|mæθs|数学|n.|Maths is not hard.|数学不难。|R|学科与活动
music|ˈmjuːzɪk|音乐|n.|I like music class.|我喜欢音乐课。|R|学科与活动
art|ɑːt|美术|n.|We draw in art class.|我们在美术课上画画。|R|学科与活动
science|ˈsaɪəns|科学|n.|Science is interesting.|科学很有趣。|R|学科与活动
subject|ˈsʌbdʒɪkt|学科|n.|My favourite subject is art.|我最喜欢的科目是美术。|K|学科与活动
sing|sɪŋ|唱歌|v.|She can sing a song.|她会唱歌。|R|学科与活动
dance|dɑːns|跳舞|v.|They dance together.|他们一起跳舞。|R|学科与活动
draw|drɔː|画画|v.|I draw a picture.|我画一幅画。|R|学科与活动
write|raɪt|写|v.|I write my name.|我写我的名字。|R|学科与活动
read|riːd|读|v.|I read every morning.|我每天早上读书。|R|学科与活动
play|pleɪ|玩；踢|v.|We play football after school.|放学后我们踢足球。|R|学科与活动
game|ɡeɪm|游戏|n.|The game is fun.|这个游戏很好玩。|R|学科与活动
toy|tɔɪ|玩具|n.|The toy is on the bed.|玩具在床上。|R|学科与活动
go|ɡəʊ|去|v.|I go to school at seven.|我七点去上学。|R|常用动词
come|kʌm|来|v.|Please come here.|请到这里来。|R|常用动词
eat|iːt|吃|v.|We eat lunch at noon.|我们中午吃午饭。|R|常用动词
drink|drɪŋk|喝|v.|Drink some water.|喝点水。|R|常用动词
sleep|sliːp|睡觉|v.|The baby sleeps at night.|婴儿晚上睡觉。|R|常用动词
run|rʌn|跑|v.|I run in the park.|我在公园跑步。|R|常用动词
walk|wɔːk|走|v.|We walk to school.|我们步行上学。|R|常用动词
jump|dʒʌmp|跳|v.|The rabbit can jump.|兔子会跳。|R|常用动词
swim|swɪm|游泳|v.|I can swim in summer.|夏天我会游泳。|R|常用动词
fly|flaɪ|飞|v.|Birds can fly.|鸟会飞。|R|常用动词
sit|sɪt|坐|v.|Sit down, please.|请坐下。|R|常用动词
stand|stænd|站|v.|Please stand up.|请起立。|R|常用动词
open|ˈəʊpən|打开|v.|Open your book.|打开你的书。|R|常用动词
close|kləʊz|关闭|v.|Close the window.|关上窗户。|R|常用动词
look|lʊk|看|v.|Look at the blackboard.|看黑板。|R|常用动词
see|siː|看见|v.|I see a bird.|我看见一只鸟。|R|常用动词
watch|wɒtʃ|观看|v.|We watch TV at home.|我们在家看电视。|R|常用动词
hear|hɪə|听见|v.|I hear a song.|我听见一首歌。|R|常用动词
listen|ˈlɪsn|听|v.|Listen to me, please.|请听我说。|R|常用动词
speak|spiːk|说（语言）|v.|I speak English at school.|我在学校说英语。|R|常用动词
talk|tɔːk|交谈|v.|We talk about the picture.|我们谈论这幅画。|R|常用动词
say|seɪ|说|v.|Say it again, please.|请再说一遍。|R|常用动词
ask|ɑːsk|问|v.|May I ask a question?|我可以问个问题吗？|R|常用动词
answer|ˈɑːnsə|回答|v.|Please answer my question.|请回答我的问题。|R|常用动词
help|help|帮助|v.|I help my mother.|我帮妈妈做事。|R|常用动词
give|ɡɪv|给|v.|Give me the book, please.|请把书给我。|R|常用动词
take|teɪk|拿；带|v.|Take your umbrella.|带上你的雨伞。|R|常用动词
get|ɡet|得到|v.|I get a gift.|我收到一份礼物。|R|常用动词
put|pʊt|放|v.|Put it on the desk.|把它放在桌上。|R|常用动词
find|faɪnd|找到|v.|I find my key.|我找到了钥匙。|R|常用动词
make|meɪk|制作|v.|Let's make a cake.|我们做个蛋糕吧。|R|常用动词
do|duː|做|v.|What do you do?|你是做什么的？|R|常用动词
have|hæv|有|v.|I have a pencil.|我有一支铅笔。|R|常用动词
like|laɪk|喜欢|v.|I like apples.|我喜欢苹果。|R|常用动词
love|lʌv|爱|v.|I love my family.|我爱我的家人。|R|常用动词
want|wɒnt|想要|v.|I want some water.|我想要一些水。|R|常用动词
need|niːd|需要|v.|I need your help.|我需要你的帮助。|R|常用动词
know|nəʊ|知道|v.|I know the answer.|我知道答案。|K|常用动词
think|θɪŋk|想|v.|I think it is right.|我认为这是对的。|K|常用动词
learn|lɜːn|学习|v.|I learn new words every day.|我每天学新单词。|R|常用动词
study|ˈstʌdi|学习|v.|We study together.|我们一起学习。|K|常用动词
work|wɜːk|工作|v.|My father works hard.|我爸爸努力工作。|R|常用动词
wash|wɒʃ|洗|v.|I wash my hands.|我洗手。|R|常用动词
clean|kliːn|打扫|v.|I clean my room.|我打扫房间。|R|常用动词
cook|kʊk|做饭|v.|Mum cooks dinner.|妈妈做晚饭。|R|常用动词
ride|raɪd|骑|v.|I ride my bike.|我骑自行车。|R|常用动词
buy|baɪ|买|v.|I buy a new book.|我买一本新书。|K|常用动词
big|bɪɡ|大的|adj.|The box is big.|这个盒子很大。|R|形容词
small|smɔːl|小的|adj.|The cat is small.|这只猫很小。|R|形容词
long|lɒŋ|长的|adj.|The pencil is long.|这支铅笔很长。|R|形容词
short|ʃɔːt|短的|adj.|Her hair is short.|她的头发很短。|R|形容词
tall|tɔːl|高的|adj.|My brother is tall.|我哥哥很高。|R|形容词
new|njuː|新的|adj.|I have a new bag.|我有一个新包。|R|形容词
old|əʊld|旧的；老的|adj.|The book is old.|这本书很旧。|R|形容词
good|ɡʊd|好的|adj.|You are a good student.|你是一个好学生。|R|形容词
bad|bæd|坏的|adj.|The weather is bad.|天气很糟糕。|R|形容词
nice|naɪs|好的；友好的|adj.|She is very nice.|她很友好。|R|形容词
happy|ˈhæpi|高兴的|adj.|I am happy today.|我今天很高兴。|R|形容词
sad|sæd|难过的|adj.|Do not be sad.|不要难过。|R|形容词
tired|ˈtaɪəd|累的|adj.|I am tired after running.|跑步后我很累。|R|形容词
hungry|ˈhʌŋɡri|饿的|adj.|I am hungry.|我饿了。|R|形容词
thirsty|ˈθɜːsti|渴的|adj.|I am thirsty.|我渴了。|R|形容词
busy|ˈbɪzi|忙的|adj.|My father is busy.|我爸爸很忙。|K|形容词
easy|ˈiːzi|容易的|adj.|This question is easy.|这道题很容易。|R|形容词
hard|hɑːd|难的|adj.|Maths is hard for me.|数学对我来说很难。|R|形容词
fast|fɑːst|快的|adj.|The train is fast.|火车很快。|R|形容词
slow|sləʊ|慢的|adj.|The bus is slow.|公交车很慢。|K|形容词
strong|strɒŋ|强壮的|adj.|The tiger is strong.|老虎很强壮。|R|形容词
beautiful|ˈbjuːtɪfl|美丽的|adj.|The flower is beautiful.|这朵花很美。|R|形容词
cute|kjuːt|可爱的|adj.|The baby is cute.|这个婴儿很可爱。|R|形容词
funny|ˈfʌni|有趣的|adj.|The story is funny.|这个故事很好笑。|R|形容词
clever|ˈklevə|聪明的|adj.|The monkey is clever.|猴子很聪明。|K|形容词
kind|kaɪnd|友善的|adj.|Our teacher is kind.|我们的老师很友善。|R|形容词
quiet|ˈkwaɪət|安静的|adj.|The classroom is quiet.|教室很安静。|K|形容词
bright|braɪt|明亮的|adj.|The room is bright.|房间很明亮。|K|形容词
in|ɪn|在…里面|prep.|The book is in the bag.|书在包里。|R|方位与时间
on|ɒn|在…上面|prep.|The cat is on the chair.|猫在椅子上。|R|方位与时间
under|ˈʌndə|在…下面|prep.|The ball is under the desk.|球在桌子下面。|R|方位与时间
behind|bɪˈhaɪnd|在…后面|prep.|The tree is behind the house.|树在房子后面。|R|方位与时间
near|nɪə|靠近|prep.|The school is near my home.|学校离我家很近。|R|方位与时间
beside|bɪˈsaɪd|在…旁边|prep.|Sit beside me.|坐在我旁边。|K|方位与时间
up|ʌp|向上|adv.|Stand up, please.|请起立。|R|方位与时间
down|daʊn|向下|adv.|Sit down, please.|请坐下。|R|方位与时间
here|hɪə|这里|adv.|Come here, please.|请到这里来。|R|方位与时间
there|ðeə|那里|adv.|The book is there.|书在那里。|R|方位与时间
today|təˈdeɪ|今天|n.|Today is Monday.|今天是星期一。|R|方位与时间
tomorrow|təˈmɒrəʊ|明天|n.|See you tomorrow.|明天见。|R|方位与时间
yesterday|ˈjestədeɪ|昨天|n.|I was busy yesterday.|我昨天很忙。|K|方位与时间
morning|ˈmɔːnɪŋ|早晨|n.|Good morning!|早上好！|R|方位与时间
afternoon|ˌɑːftəˈnuːn|下午|n.|Good afternoon!|下午好！|R|方位与时间
evening|ˈiːvnɪŋ|傍晚|n.|We have dinner in the evening.|我们傍晚吃晚饭。|R|方位与时间
night|naɪt|夜晚|n.|Good night!|晚安！|R|方位与时间
day|deɪ|天；白天|n.|Have a nice day!|祝你有美好的一天！|R|方位与时间
week|wiːk|星期|n.|There are seven days in a week.|一周有七天。|R|方位与时间
month|mʌnθ|月份|n.|This month is December.|这个月是十二月。|K|方位与时间
year|jɪə|年|n.|Happy New Year!|新年快乐！|R|方位与时间
hour|ˈaʊə|小时|n.|I read for one hour.|我读一小时书。|K|方位与时间
weekend|ˌwiːkˈend|周末|n.|We play on the weekend.|我们周末玩。|R|方位与时间
doctor|ˈdɒktə|医生|n.|The doctor helps people.|医生帮助人们。|R|职业
nurse|nɜːs|护士|n.|The nurse is kind.|护士很和蔼。|R|职业
farmer|ˈfɑːmə|农民|n.|The farmer works on a farm.|农民在农场工作。|R|职业
worker|ˈwɜːkə|工人|n.|My uncle is a worker.|我叔叔是工人。|R|职业
policeman|pəˈliːsmən|警察|n.|The policeman is helpful.|警察乐于助人。|R|职业
cook|kʊk|厨师|n.|He is a cook in a restaurant.|他是一家餐馆的厨师。|K|职业
singer|ˈsɪŋə|歌手|n.|She is a famous singer.|她是位著名歌手。|K|职业
pilot|ˈpaɪlət|飞行员|n.|The pilot flies a plane.|飞行员开飞机。|K|职业
football|ˈfʊtbɔːl|足球|n.|We play football after school.|放学后我们踢足球。|R|运动
basketball|ˈbɑːskɪtbɔːl|篮球|n.|He can play basketball.|他会打篮球。|R|运动
tennis|ˈtenɪs|网球|n.|They play tennis on Friday.|他们周五打网球。|K|运动
ball|bɔːl|球|n.|The ball is red.|这个球是红色的。|R|运动
team|tiːm|队伍|n.|Our team can win.|我们队能赢。|K|运动
win|wɪn|赢|v.|We want to win.|我们想赢。|R|运动
race|reɪs|赛跑|n.|He is in the race.|他参加了赛跑。|K|运动
sky|skaɪ|天空|n.|The sky is blue.|天空是蓝色的。|R|自然
sea|siː|海|n.|The sea is big.|海很大。|R|自然
river|ˈrɪvə|河流|n.|The river is long.|这条河很长。|R|自然
lake|leɪk|湖|n.|There is a lake in the park.|公园里有一个湖。|R|自然
mountain|ˈmaʊntən|山|n.|The mountain is high.|这座山很高。|R|自然
tree|triː|树|n.|The tree is green.|这棵树是绿色的。|R|自然
flower|ˈflaʊə|花|n.|The flower is beautiful.|这朵花很美。|R|自然
grass|ɡrɑːs|草|n.|The grass is green.|草是绿色的。|R|自然
leaf|liːf|叶子|n.|The leaf is yellow.|这片叶子是黄色的。|K|自然
forest|ˈfɒrɪst|森林|n.|The forest is dark.|森林很暗。|K|自然
farm|fɑːm|农场|n.|We visit the farm.|我们参观农场。|R|自然
beach|biːtʃ|沙滩|n.|We play on the beach.|我们在沙滩上玩。|K|自然
feel|fiːl|感觉|v.|I feel happy.|我感到开心。|K|感受
excited|ɪkˈsaɪtɪd|兴奋的|adj.|The children are excited.|孩子们很兴奋。|K|感受
afraid|əˈfreɪd|害怕的|adj.|The cat is afraid.|猫很害怕。|K|感受
proud|praʊd|自豪的|adj.|I am proud of you.|我为你感到自豪。|K|感受
sorry|ˈsɒri|抱歉的|adj.|I am sorry.|对不起。|R|感受
thank|θæŋk|感谢|v.|Thank you very much.|非常感谢。|R|感受
""".strip().splitlines()

# 高频易混词对：小学阶段常见的词义/用法辨析
TRAP_PAIRS = [
    ('borrow', 'lend', '借入', '借出', 'Can I borrow your ruler?', '我能借你的尺子吗？'),
    ('learn', 'study', '学习（获得知识）', '学习（研读过程）', 'I learn new words every day.', '我每天学新单词。'),
    ('look', 'see', '看（动作）', '看见（结果）', 'Look at the bird in the tree.', '看树上的那只鸟。'),
    ('listen', 'hear', '听（动作）', '听见（结果）', 'Listen to the song, please.', '请听这首歌。'),
    ('say', 'speak', '说（内容）', '说（语言）', 'Say hello to your teacher.', '向你的老师问好。'),
    ('bring', 'take', '带来', '带走', 'Bring your book to school.', '把你的书带到学校。'),
    ('home', 'house', '家（概念）', '房子（建筑）', 'I go home after school.', '放学后我回家。'),
    ('family', 'home', '家人', '家（地点）', 'I love my family.', '我爱我的家人。'),
    ('nice', 'good', '友好的', '好的', 'She is very nice to me.', '她对我很友好。'),
    ('tall', 'high', '人/物高', '位置高', 'My brother is tall.', '我哥哥很高。'),
]


def parse():
    words = []
    seen = set()
    for line in ROWS:
        if not line.strip():
            continue
        parts = line.split('|')
        if len(parts) != 8:
            raise SystemExit('词表格式错误：' + line)
        w, ipa, cn, pos, ex, zh, tier, theme = [p.strip() for p in parts]
        if w in seen:
            continue
        seen.add(w)
        words.append(OrderedDict([
            ('w', w), ('ipa', '/' + ipa + '/'), ('cn', cn), ('pos', pos),
            ('ex', ex), ('zh', zh), ('tier', tier), ('theme', theme),
        ]))
    return words


def senses_for(item):
    return [OrderedDict([
        ('text', item['cn']), ('sense_level', 'S1'), ('is_trap', False),
        ('error_mech', []), ('example', item['ex']), ('example_zh', item['zh']),
        ('source', '教学仿真例句 · 小学主题语境'), ('carrier', 'C1'),
        ('collocations', []),
    ])]


def main():
    words = parse()
    required = [x for x in words if x['tier'] == 'R']
    recommended = [x for x in words if x['tier'] == 'K']
    total = len(words)
    print('解析词表：共 %d 词（掌握 %d / 了解 %d）' % (total, len(required), len(recommended)))

    word_rows = [OrderedDict([
        ('w', x['w']), ('headword', x['w']), ('ipa', x['ipa']), ('ipa_source', '教学标注'),
        ('level', '小学'), ('theme', x['theme']),
        ('core_tier', 'required' if x['tier'] == 'R' else 'recommended'),
        ('trap_focus', x['cn']), ('core_meaning', x['cn']),
        ('note', '小学主题词 · 教学仿真内容'),
        ('senses', senses_for(x)), ('layer', 'L1-仿真语境'),
    ]) for x in words]

    lex = []
    for i, x in enumerate(words):
        sid = 's_primary_%s' % x['w']
        lex.append(OrderedDict([
            ('w', x['w']), ('ipa', x['ipa']), ('pos', x['pos']),
            ('tag', '小学掌握' if x['tier'] == 'R' else '小学了解'),
            ('tagc', 'b'), ('note', x['cn'] + ' · 小学主题语境'),
            ('root', x['theme'] + ' · 教学仿真'), ('origin', '教学仿真'),
            ('focus', sid),
            ('senses', [OrderedDict([
                ('sense_id', sid), ('text', x['cn']), ('sense_level', 'S1'),
                ('error_mech', []), ('is_trap', False), ('trap_of', []),
                ('example', OrderedDict([
                    ('en', x['ex']), ('zh', x['zh']),
                    ('source', '教学仿真例句 · 小学主题语境'), ('carrier', 'C1'),
                ])),
                ('collocations', []),
            ])]),
            ('word_family', []), ('confusable', []), ('carriers', ['C1']),
            ('level', 'T1' if x['tier'] == 'R' else 'T2'), ('trap_count', 0),
        ]))

    collocs = [OrderedDict([
        ('w', x['w']), ('headword', x['w']), ('ipa', x['ipa']), ('level', '小学'),
        ('core_tier', 'required' if x['tier'] == 'R' else 'recommended'),
        ('note', x['theme']),
        ('groups', [OrderedDict([
            ('sense', x['cn']), ('is_trap', False),
            ('collocations', [OrderedDict([
                ('text', x['w']), ('type', '核心词'),
                ('example', x['ex']), ('example_zh', x['zh']),
                ('source', '教学仿真例句 · 小学主题语境'),
                ('example_method', '教学仿真'),
            ])]),
        ])]),
        ('colloc_count', 1), ('layer', 'L1-仿真语境'),
    ]) for x in words]

    by_w = {x['w']: x for x in words}
    traps = []
    for a, b, cn_a, cn_b, ex, zh in TRAP_PAIRS:
        for w, mine, other in ((a, cn_a, cn_b), (b, cn_b, cn_a)):
            item = by_w.get(w)
            if not item:
                continue
            traps.append(OrderedDict([
                ('no', len(traps) + 1), ('w', w), ('headword', w), ('ipa', item['ipa']),
                ('level', '小学'), ('layer', 'L1-仿真语境'), ('featured', True),
                ('source_basis', '小学常见用法辨析'), ('sense_id', 's_primary_' + w),
                ('sense_text', mine), ('sense_level', 'S1'),
                ('common_senses', [other]), ('answer_form', w),
                ('example', ex), ('example_zh', zh),
            ]))

    # 词义选择题：例句挖空，选项取同主题或相邻主题的其他词
    quizzes = []
    pool = [x for x in words if x['pos'].startswith('n.') or x['pos'].startswith('v.')
            or x['pos'].startswith('adj.')]
    for i, x in enumerate(pool[:120]):
        distract = []
        for y in pool[(i * 7 + 5) % len(pool):] + pool:
            if y['w'] == x['w'] or y['w'] in distract or y['pos'] != x['pos']:
                continue
            distract.append(y['w'])
            if len(distract) == 3:
                break
        quizzes.append(OrderedDict([
            ('no', i + 1), ('w', x['w']), ('headword', x['w']),
            ('stem', x['ex'].replace(x['w'], '____').replace(x['w'].capitalize(), '____')),
            ('stem_cn', x['zh']), ('carrier', 'C1'), ('difficulty', '基础'),
            ('module', '词义理解'), ('options', [x['w']] + distract),
            ('answer', x['w']), ('answer_text', x['cn']),
            ('sense_text', x['cn']), ('sense_level', 'S1'),
        ]))

    coverage = [OrderedDict([
        ('w', x['w']), ('ipa', x['ipa']), ('pos', x['pos']), ('theme', x['theme']),
        ('tier', 'required' if x['tier'] == 'R' else 'recommended'),
        ('deep', True), ('sense_count', 1), ('is_phrase', False),
    ]) for x in words]

    highfreq = [OrderedDict([
        ('no', i + 1), ('freq', total - i), ('w', x['w']), ('headword', x['w']),
        ('ipa', x['ipa']), ('cn_raw', x['cn']), ('senses', [x['cn']]),
    ]) for i, x in enumerate(words)]

    paraphrases = [OrderedDict([
        ('w', x['w']),
        ('senses', [OrderedDict([('pos', x['pos']), ('meaning', x['cn']),
                                 ('collocation', x['w'])])]),
        ('source', '教学仿真'),
    ]) for x in words]

    units = []
    for i in range(0, total, 10):
        units.append(OrderedDict([
            ('day', i // 10 + 1), ('words', [x['w'] for x in words[i:i + 10]]),
        ]))

    packs = OrderedDict([
        ('lex.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学精修词库'), ('count', len(lex)),
                                  ('level', '掌握 ' + str(len(required)) + ' / 了解 ' + str(len(recommended)))])),
            ('words', lex)])),
        ('words.json', OrderedDict([
            ('meta', OrderedDict([
                ('name', '小学英语主题核心词'), ('subtitle', '课标主题 · 掌握 / 了解分层'),
                ('status', '基础包'), ('description', '按小学阶段课程主题组织的核心词，掌握层需会认会用，了解层以认读理解为主。'),
                ('coverage', OrderedDict([
                    ('current_words', total), ('current_senses', total),
                    ('example_sentences', total), ('by_layer', {'掌握': len(required), '了解': len(recommended)}),
                ])),
                ('copyright', '单词义项与例句均为教学仿真自研，不照搬教材原文。'),
            ])), ('words', word_rows)])),
        ('traps.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学常见用法辨析'), ('count', len(traps)),
                                  ('coverage', OrderedDict([('total_words', len(traps)),
                                                            ('featured_words', len(traps))]))])),
            ('words', traps)])),
        ('collocations.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学主题搭配'), ('count', len(collocs)),
                                  ('coverage', OrderedDict([
                                      ('current_words', len(collocs)),
                                      ('current_collocations', len(collocs)),
                                      ('examples_by_method', {'教学仿真': len(collocs), '手工精修': 0}),
                                  ]))])),
            ('words', collocs)])),
        ('quizzes.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学词义专项'), ('count', len(quizzes)),
                                  ('coverage', OrderedDict([('total_questions', len(quizzes))]))])),
            ('questions', quizzes)])),
        ('highfreq.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学高频主题词'), ('count', len(highfreq)),
                                  ('total', len(highfreq))])), ('words', highfreq)])),
        ('coverage.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学词汇覆盖层'), ('count', total),
                                  ('coverage', OrderedDict([
                                      ('total_words', total), ('required_words', len(required)),
                                      ('recommended_words', len(recommended)),
                                  ]))])),
            ('words', coverage)])),
        ('paraphrases.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学自研释义'), ('count', len(paraphrases)),
                                  ('coverage', OrderedDict([
                                      ('paraphrased_words', len(paraphrases)),
                                      ('required_layer_total', len(required)),
                                      ('remaining_in_required', 0),
                                  ]))])),
            ('words', paraphrases)])),
        ('plans.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学词汇分阶计划'),
                                  ('subtitle', '掌握层优先 · 了解层拓展'),
                                  ('status', '基础包')])),
            ('units', units)])),
    ])

    for name, data in packs.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        print('  生成 %s' % name)

    profile = OrderedDict([
        ('stage', 'primary'), ('label', '小学英语'), ('shortLabel', '小学'),
        ('examDate', '2027-06-30'), ('totalWords', total),
        ('tiers', OrderedDict([
            ('free', min(60, len(required))),
            ('materials', len(required)),
            ('all', total),
        ])),
        ('themePrefix', 'T-'),
        ('copy', OrderedDict([
            ('countdown', '距小学毕业'), ('progressLabel', '小学词库掌握进度'),
            ('homeTitle', '首页 · 今日任务'),
            ('progressLine', '红=新词 · 绿=已学完 · 掌握 %d / 了解 %d' % (len(required), len(recommended))),
            ('quizTitle', '小学词义辨析'),
        ])),
        ('dataFiles', OrderedDict([(k[:-5], k) for k in packs.keys()])),
    ])
    with open(os.path.join(OUT, 'profile.json'), 'w', encoding='utf-8') as f:
        json.dump(profile, f, ensure_ascii=False, indent=2)
    print('小学资料包完成：掌握 %d / 了解 %d / 共 %d 词' % (len(required), len(recommended), total))


if __name__ == '__main__':
    main()
